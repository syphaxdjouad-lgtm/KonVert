import { stripe } from '@/lib/stripe'
import { findCustomerIds, isStripeMissing, listCheckoutSessions, listSubscriptions } from '@/lib/stripe/customer'
import { supabaseAdmin } from '@/lib/supabase/admin'

// Both buckets store the files of a user under `${userId}/`.
const USER_BUCKETS = ['pages-images', 'konvert-product-images']
const BATCH = 100
const MAX_BATCHES = 500

type DbError = { message: string; code?: string } | null

function check(error: DbError, label: string): void {
  // Table missing from this database: nothing to delete.
  if (!error || error.code === '42P01' || error.code === 'PGRST205') return
  throw new Error(`${label}: ${error.message}`)
}

/**
 * Cancels everything that could still bill the account, for all its Stripe
 * customers. Throws if anything could not be checked or canceled.
 */
export async function cancelAllBilling(userId: string, email: string | undefined): Promise<void> {
  const { data: row, error } = await supabaseAdmin
    .from('subscriptions')
    .select('stripe_customer_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(`subscriptions read: ${error.message}`)

  for (const customerId of await findCustomerIds(userId, email, row?.stripe_customer_id)) {
    // An open checkout paid after the deletion would start a new subscription.
    for (const session of await listCheckoutSessions(customerId) ?? []) {
      if (session.status === 'open') await stripe.checkout.sessions.expire(session.id)
    }
    for (const sub of await listSubscriptions(customerId) ?? []) {
      if (sub.status === 'canceled' || sub.status === 'incomplete_expired') continue
      try {
        await stripe.subscriptions.cancel(sub.id)
      } catch (err) {
        if (!isStripeMissing(err)) throw err // missing: already canceled
      }
    }
  }
}

async function deleteFolder(bucket: string, folder: string): Promise<void> {
  const storage = supabaseAdmin.storage.from(bucket)
  for (let i = 0; i < MAX_BATCHES; i++) {
    const { data, error } = await storage.list(folder, { limit: BATCH })
    if (error) {
      if (/bucket not found/i.test(error.message)) return
      throw new Error(`storage list ${bucket}: ${error.message}`)
    }
    if (!data || data.length === 0) return
    // Folders have no id. They disappear once empty.
    for (const entry of data) if (!entry.id) await deleteFolder(bucket, `${folder}/${entry.name}`)
    const files = data.filter(entry => entry.id).map(entry => `${folder}/${entry.name}`)
    if (files.length > 0) {
      const { error: removeError } = await storage.remove(files)
      if (removeError) throw new Error(`storage remove ${bucket}: ${removeError.message}`)
    }
  }
  throw new Error(`storage ${bucket}: files left after ${MAX_BATCHES} batches`)
}

async function deletePages(userId: string): Promise<void> {
  // By batches: the ids travel in the URL of the request.
  for (let i = 0; i < MAX_BATCHES; i++) {
    const { data, error } = await supabaseAdmin.from('pages').select('id').eq('user_id', userId).limit(BATCH)
    check(error, 'pages read')
    const ids = (data ?? []).map(p => p.id as string)
    if (ids.length === 0) return
    check((await supabaseAdmin.from('analytics_events').delete().in('page_id', ids)).error, 'analytics_events')
    check((await supabaseAdmin.from('pages').delete().in('id', ids)).error, 'pages')
  }
  throw new Error(`pages left after ${MAX_BATCHES} batches`)
}

/**
 * Deletes the data, then the login. Each step can be replayed: after a
 * failure the login still exists, and the user can start again.
 */
export async function deleteAccountData(userId: string, email: string | undefined): Promise<void> {
  for (const bucket of USER_BUCKETS) await deleteFolder(bucket, userId)
  await deletePages(userId)

  const rows: Array<[table: string, column: string, value: string]> = [
    ['stores', 'user_id', userId],
    ['workspaces', 'owner_id', userId],
    ['subscriptions', 'user_id', userId],
  ]
  if (email) {
    // These tables only know the person by email, always stored in lower case.
    const normalized = email.trim().toLowerCase()
    for (const table of ['public_previews', 'invitations', 'workspace_members']) rows.push([table, 'email', normalized])
  }
  rows.push(['users', 'id', userId])
  for (const [table, column, value] of rows) {
    check((await supabaseAdmin.from(table).delete().eq(column, value)).error, table)
  }

  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId)
  if (error && error.code !== 'user_not_found') throw new Error(`auth user: ${error.message}`)
}
