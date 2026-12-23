'use server'

import { createClient } from '@/lib/supabase/server'
import * as Sentry from '@sentry/nextjs'
import { cancelAllBilling, deleteAccountData } from '@/lib/account/delete-account'
import { revalidatePath } from 'next/cache'
import { getAppUrl } from '@/lib/env'
import { authCallbackUrl, PASSWORD_PATH } from '@/lib/auth/recovery'

export async function updateProfileName(formData: FormData) {
  const name = (formData.get('name') as string)?.trim()
  if (!name || name.length < 2) return { error: 'Nom trop court' }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non connecté' }

  const { error } = await supabase
    .from('users')
    .update({ name })
    .eq('id', user.id)

  if (error) return { error: 'Erreur lors de la mise à jour' }
  // Layout inclus : l'avatar de l'en-tête lit le même nom.
  revalidatePath('/dashboard', 'layout')
  return { success: true }
}

export async function sendPasswordReset() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return { error: 'Email introuvable' }

  const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
    redirectTo: authCallbackUrl(getAppUrl(), PASSWORD_PATH),
  })

  if (error) return { error: 'Erreur envoi email' }
  return { success: true }
}

export async function deleteAccount(): Promise<{ success: true; error?: undefined } | { success?: undefined; error: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non connecté' }

  // La facturation d'abord : sans compte, le client ne pourrait plus résilier.
  try {
    await cancelAllBilling(user.id, user.email)
  } catch (err) {
    console.error('[deleteAccount] billing:', err)
    Sentry.captureException(err, { tags: { action: 'deleteAccount', phase: 'billing' }, extra: { userId: user.id } })
    return { error: 'Ton abonnement n\'a pas pu être résilié. Rien n\'a été supprimé. Réessaie dans quelques minutes ou écris à contact@konvertpilot.com.' }
  }

  try {
    await deleteAccountData(user.id, user.email)
  } catch (err) {
    console.error('[deleteAccount] data:', err)
    Sentry.captureException(err, { tags: { action: 'deleteAccount', phase: 'data' }, extra: { userId: user.id } })
    return { error: 'La suppression est incomplète, mais plus aucun abonnement n\'est actif. Réessaie pour terminer, ou écris à contact@konvertpilot.com.' }
  }

  // Déconnecter côté client
  await supabase.auth.signOut()

  return { success: true }
}
