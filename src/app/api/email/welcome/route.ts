import { NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { emailWelcome } from '@/lib/email/templates'
import { rateLimitAsync } from '@/lib/security/ratelimit'
import { createClient } from '@/lib/supabase/server'

// Email de bienvenue : session obligatoire. Le destinataire est toujours
// l'email du compte connecté et le nom vient du profil — le corps de la
// requête est ignoré (aucun envoi vers une adresse arbitraire).

export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }

  // 3 welcome emails par compte et par heure (quota Resend)
  const rl = await rateLimitAsync(`welcome:${user.id}`, 3, 60 * 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Trop de requêtes' }, { status: 429 })
  }

  try {
    const { data: profile } = await supabase
      .from('users')
      .select('name')
      .eq('id', user.id)
      .maybeSingle<{ name: string | null }>()

    const name = profile?.name?.trim() || user.email.split('@')[0] || ''

    const { subject, html } = emailWelcome(name)
    await sendEmail({ to: user.email, subject, html })

    return NextResponse.json({ sent: true })
  } catch (err) {
    console.error('[email/welcome]', err)
    return NextResponse.json({ sent: false, error: 'Email send failed' }, { status: 500 })
  }
}
