import { NextResponse } from 'next/server'
import { rateLimitAsync } from '@/lib/security/ratelimit'
import { createClient } from '@/lib/supabase/server'
import { sendWelcomeOnce } from '@/lib/email/welcome'

// Email de bienvenue juste après une inscription qui crée directement une
// session (confirmation d'email désactivée). Session obligatoire : envoi à
// l'email du compte uniquement, nom lu dans le profil, une seule fois par
// utilisateur (marqueur users.welcome_sent_at). Le corps de la requête est
// ignoré. Quand la confirmation est active, l'envoi a lieu dans
// /auth/callback au moment de la confirmation.

export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }

  const rl = await rateLimitAsync(`welcome:${user.id}`, 3, 60 * 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Trop de requêtes' }, { status: 429 })
  }

  const result = await sendWelcomeOnce(user.id, user.email)
  if (result === 'failed') {
    return NextResponse.json({ sent: false, error: 'Email send failed' }, { status: 500 })
  }
  return NextResponse.json({ sent: result === 'sent' })
}
