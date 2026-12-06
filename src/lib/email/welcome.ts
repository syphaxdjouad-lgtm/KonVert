import { supabaseAdmin } from '@/lib/supabase/admin'
import { sendEmail } from '@/lib/email'
import { emailWelcome } from '@/lib/email/templates'

export type WelcomeResult = 'sent' | 'skipped' | 'failed'

type PgError = { code?: string; message: string } | null

// Colonne welcome_sent_at absente (migration 20261206 pas encore appliquée).
function isMissingColumn(error: PgError): boolean {
  return !!error && (error.code === '42703' || error.code === 'PGRST204' || /welcome_sent_at/.test(error.message))
}

function displayName(name: string | null | undefined, email: string): string {
  return name?.trim() || email.split('@')[0] || ''
}

/**
 * Envoie l'email de bienvenue une seule fois par utilisateur, à l'adresse du
 * compte, avec le nom du profil. Le marqueur `users.welcome_sent_at` est posé
 * de façon atomique AVANT l'envoi (update conditionnel `is null`) : deux
 * appels concurrents ne peuvent pas envoyer deux fois.
 *
 * Si la colonne n'existe pas encore en base, on envoie sans marqueur (les
 * points d'appel — confirmation d'email, inscription avec session — ne se
 * produisent qu'une fois par compte en pratique).
 */
export async function sendWelcomeOnce(userId: string, email: string): Promise<WelcomeResult> {
  const sentAt = new Date().toISOString()
  const { data, error } = await supabaseAdmin
    .from('users')
    .update({ welcome_sent_at: sentAt })
    .eq('id', userId)
    .is('welcome_sent_at', null)
    .select('name')

  let name: string | null | undefined
  let marked = false

  if (error) {
    if (!isMissingColumn(error)) {
      console.error('[welcome] marker update failed:', error.message)
      return 'failed'
    }
    console.warn('[welcome] users.welcome_sent_at missing — sending without marker')
    const { data: profile } = await supabaseAdmin
      .from('users')
      .select('name')
      .eq('id', userId)
      .maybeSingle<{ name: string | null }>()
    name = profile?.name
  } else {
    const rows = (data ?? []) as { name: string | null }[]
    if (rows.length === 0) return 'skipped' // déjà envoyé (ou profil absent)
    name = rows[0]?.name
    marked = true
  }

  try {
    const { subject, html } = emailWelcome(displayName(name, email))
    await sendEmail({ to: email, subject, html })
    return 'sent'
  } catch (err) {
    console.error('[welcome] send failed:', err)
    if (marked) {
      // Libère le marqueur pour qu'un prochain passage puisse réessayer.
      await supabaseAdmin.from('users').update({ welcome_sent_at: null }).eq('id', userId).eq('welcome_sent_at', sentAt)
    }
    return 'failed'
  }
}
