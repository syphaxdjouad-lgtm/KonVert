import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = Record<string, unknown>
const m = vi.hoisted(() => ({
  admin: {} as unknown,
  steps: [] as string[],
  db: {} as Record<string, Row[]>,
  failTable: null as string | null,
  files: {} as Record<string, string[]>,
  storageError: null as null | { message: string },
  customers: [] as Row[],
  subs: {} as Record<string, Row[]>,
  sessions: [] as Row[],
  cancel: vi.fn(),
  expire: vi.fn(),
  listError: null as unknown,
  deleteUser: vi.fn(),
  reset: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'u1', email: 'Lea@example.com' } } }),
      signOut: async () => ({ error: null }),
      resetPasswordForEmail: m.reset,
    },
  }),
}))
vi.mock('@/lib/stripe', () => ({
  stripe: {
    customers: { list: async () => { if (m.listError) throw m.listError; return { data: m.customers } } },
    subscriptions: { list: async ({ customer }: { customer: string }) => ({ data: m.subs[customer] ?? [] }), cancel: m.cancel },
    checkout: { sessions: { list: async ({ customer }: { customer: string }) => ({ data: m.sessions.filter(s => s.customer === customer) }), expire: m.expire } },
  },
}))

// Read lazily: mocks run before `admin` is defined.
const { lazyAdmin } = vi.hoisted(() => ({ lazyAdmin: () => new Proxy({}, { get: (_t, prop) => (m.admin as Record<PropertyKey, unknown>)[prop] }) }))
vi.mock('@supabase/supabase-js', () => ({ createClient: lazyAdmin }))
vi.mock('@/lib/supabase/admin', () => ({ supabaseAdmin: lazyAdmin() }))

const admin = {
  from: (table: string) => {
    const build = (op: string) => {
      const filters: Array<(r: Row) => boolean> = []
      let max = Infinity
      const exec = () => {
        if (op === 'delete') m.steps.push(`delete ${table}`)
        if (m.failTable === table && op === 'delete') return { data: null, error: { message: 'boom' } }
        const rows = (m.db[table] ??= [])
        const hit = rows.filter(r => filters.every(f => f(r))).slice(0, max)
        if (op === 'delete') m.db[table] = rows.filter(r => !hit.includes(r))
        return { data: hit, error: null }
      }
      const one = async () => { const r = exec(); return { ...r, data: r.data?.[0] ?? null } }
      const chain: Record<string, unknown> = {
        eq: (c: string, v: unknown) => { filters.push(r => r[c] === v); return chain },
        in: (c: string, v: unknown[]) => { filters.push(r => v.includes(r[c])); return chain },
        limit: (n: number) => { max = n; return chain },
        single: one, maybeSingle: one,
        then: (res: (v: unknown) => unknown) => Promise.resolve(exec()).then(res),
      }
      return chain
    }
    return { select: () => build('select'), delete: () => build('delete') }
  },
  storage: {
    from: (bucket: string) => ({
      list: async (prefix: string) => {
        if (m.storageError) return { data: null, error: m.storageError }
        const names = new Map<string, string | null>()
        for (const f of m.files[bucket] ?? []) {
          if (!f.startsWith(`${prefix}/`)) continue
          const [head, ...rest] = f.slice(prefix.length + 1).split('/')
          names.set(head!, rest.length ? null : 'id')
        }
        return { data: [...names].map(([name, id]) => ({ name, id })), error: null }
      },
      remove: async (paths: string[]) => {
        m.steps.push(`remove ${bucket}`)
        m.files[bucket] = (m.files[bucket] ?? []).filter(f => !paths.includes(f))
        return { data: [], error: null }
      },
    }),
  },
  auth: { admin: { deleteUser: m.deleteUser } },
}

import { deleteAccount, sendPasswordReset } from './actions'

const live = (id: string, status = 'active') => ({ id, status })

beforeEach(() => {
  m.admin = admin
  m.steps = []
  m.failTable = null
  m.storageError = null
  m.listError = null
  m.customers = []
  m.sessions = []
  m.subs = { cus_1: [live('sub_1')] }
  m.files = {
    'pages-images': ['u1/product/a.png', 'u1/before/b.png', 'u2/product/c.png'],
    'konvert-product-images': ['u1/d.png'],
  }
  m.db = {
    users: [{ id: 'u1' }],
    subscriptions: [{ user_id: 'u1', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1' }],
    pages: Array.from({ length: 250 }, (_, i) => ({ id: `p${i}`, user_id: 'u1' })),
    analytics_events: [{ page_id: 'p0' }, { page_id: 'p249' }, { page_id: 'other' }],
    public_previews: [{ email: 'lea@example.com' }, { email: 'x@y.z' }],
    invitations: [{ email: 'lea@example.com' }],
    workspace_members: [{ email: 'lea@example.com' }, { email: 'x@y.z' }],
    stores: [{ user_id: 'u1' }], workspaces: [{ owner_id: 'u1' }],
  }
  m.cancel.mockReset().mockResolvedValue({})
  m.expire.mockReset().mockResolvedValue({})
  m.deleteUser.mockReset().mockImplementation(async () => { m.steps.push('deleteUser'); return { error: null } })
  m.reset.mockReset().mockResolvedValue({ error: null })
})

describe('deleteAccount', () => {
  it('cancels every subscription of every customer of the account', async () => {
    m.customers = [{ id: 'cus_old', metadata: { supabase_user_id: 'u1' } }, { id: 'cus_x', metadata: { supabase_user_id: 'u2' } }]
    m.subs = {
      cus_1: [live('sub_1'), live('sub_2', 'past_due'), live('sub_3', 'incomplete'), live('sub_dead', 'canceled')],
      cus_old: [live('sub_old')], cus_x: [live('sub_x')],
    }
    m.sessions = [{ id: 'cs_open', status: 'open', customer: 'cus_1' }]
    expect(await deleteAccount()).toEqual({ success: true })
    expect(m.cancel.mock.calls.map(c => c[0]).sort()).toEqual(['sub_1', 'sub_2', 'sub_3', 'sub_old'])
    expect(m.expire).toHaveBeenCalledWith('cs_open')
  })

  it('stops before any deletion when a cancellation fails', async () => {
    m.cancel.mockRejectedValue(new Error('stripe down'))
    const res = await deleteAccount()
    expect(res.error).toMatch(/abonnement.*Rien n'a été supprimé/)
    expect(m.steps).toEqual([])
  })

  it('stops before any deletion when Stripe cannot be read', async () => {
    m.listError = new Error('timeout')
    expect((await deleteAccount()).error).toBeTruthy()
    expect(m.steps).toEqual([])
  })

  it('goes on when the subscription is already canceled', async () => {
    m.cancel.mockRejectedValue(Object.assign(new Error('No such subscription'), { code: 'resource_missing' }))
    expect(await deleteAccount()).toEqual({ success: true })
  })

  it('removes files, previews and email invitations, and nothing of the others', async () => {
    expect(await deleteAccount()).toEqual({ success: true })
    expect(m.files).toEqual({ 'pages-images': ['u2/product/c.png'], 'konvert-product-images': [] })
    expect(m.db.public_previews).toEqual([{ email: 'x@y.z' }])
    expect(m.db.workspace_members).toEqual([{ email: 'x@y.z' }])
    expect(m.db.invitations).toEqual([])
    expect(m.db.pages).toEqual([])
    expect(m.db.analytics_events).toEqual([{ page_id: 'other' }])
    expect(m.db.users).toEqual([])
  })

  it.each(['pages', 'public_previews', 'workspace_members', 'users'])('reports a failed deletion of %s and keeps the login', async (table) => {
    m.failTable = table
    expect((await deleteAccount()).error).toMatch(/incomplète/)
    expect(m.deleteUser).not.toHaveBeenCalled()
  })

  it('reports a storage failure, but accepts a bucket that does not exist', async () => {
    m.storageError = { message: 'storage down' }
    expect((await deleteAccount()).error).toMatch(/incomplète/)
    m.storageError = { message: 'Bucket not found' }
    expect(await deleteAccount()).toEqual({ success: true })
  })

  it('reports a failure to delete the login', async () => {
    m.deleteUser.mockResolvedValue({ error: { message: 'boom' } })
    expect((await deleteAccount()).error).toMatch(/incomplète/)
  })
})

describe('sendPasswordReset', () => {
  it('sends a link that goes through the callback to the password page', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example')
    await sendPasswordReset()
    vi.unstubAllEnvs()
    expect(m.reset.mock.calls[0]![1]).toEqual({
      redirectTo: 'https://app.example/auth/callback?next=%2Fdashboard%2Fsettings%2Fpassword',
    })
  })
})
