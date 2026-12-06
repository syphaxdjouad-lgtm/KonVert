import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/lib/security/safe-next-path'
import { sendWelcomeOnce } from '@/lib/email/welcome'

// GET /auth/callback?code=...&next=/dashboard
// Cible du lien de confirmation d'email (emailRedirectTo du signup). Échange
// le code contre une session, envoie l'email de bienvenue (une seule fois par
// compte) puis redirige vers `next`, limité au dashboard ou à /pricing.

function safeCallbackNext(raw: string | null): string {
  if (raw && (raw === '/pricing' || raw.startsWith('/pricing?'))) {
    // Mêmes garde-fous que safeNextPath, appliqués au suffixe de /pricing.
    const asDashboard = '/dashboard' + raw.slice('/pricing'.length)
    return safeNextPath(asDashboard, '') === asDashboard ? raw : '/dashboard'
  }
  return safeNextPath(raw)
}

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin
  const code = req.nextUrl.searchParams.get('code')
  const next = safeCallbackNext(req.nextUrl.searchParams.get('next'))

  if (!code) {
    return NextResponse.redirect(`${origin}/login`)
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) {
    console.error('[auth/callback] exchange failed:', error.message)
    return NextResponse.redirect(`${origin}/login?error=confirmation`)
  }

  const { data: { user } } = await supabase.auth.getUser()
  if (user?.email) {
    // Un échec d'envoi ne doit jamais bloquer la connexion.
    await sendWelcomeOnce(user.id, user.email).catch((err) => {
      console.error('[auth/callback] welcome:', err)
    })
  }

  return NextResponse.redirect(`${origin}${next}`)
}
