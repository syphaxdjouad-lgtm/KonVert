import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/lib/security/safe-next-path'
import { sendWelcomeOnce } from '@/lib/email/welcome'
import { PASSWORD_PATH } from '@/lib/auth/recovery'

// GET /auth/callback?code=...&next=/dashboard
// Cible du lien de confirmation d'email (emailRedirectTo du signup). Échange
// le code contre une session, envoie l'email de bienvenue (une seule fois par
// compte) puis redirige vers `next`, limité au dashboard ou à /pricing.
// Sert aussi au lien « mot de passe oublié » (next = page de nouveau mot de passe).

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

  const recovery = next === PASSWORD_PATH
  // Lien expiré : Supabase revient ici sans code, avec error_code.
  const linkError = req.nextUrl.searchParams.get('error_code') ?? req.nextUrl.searchParams.get('error')

  if (!code && !linkError && !recovery) {
    return NextResponse.redirect(`${origin}/login`)
  }

  const supabase = await createClient()
  const failure = code
    ? (await supabase.auth.exchangeCodeForSession(code)).error?.message
    : linkError ?? 'missing code'
  if (failure) {
    console.error('[auth/callback] exchange failed:', failure)
    if (!recovery) return NextResponse.redirect(`${origin}/login?error=confirmation`)
    // Déjà connecté : /login renverrait au dashboard sans explication.
    const { data: { user } } = await supabase.auth.getUser()
    return NextResponse.redirect(`${origin}${user ? `${PASSWORD_PATH}?error=expired` : '/login?error=recovery'}`)
  }

  // Compte existant qui change de mot de passe : pas d'email de bienvenue.
  if (recovery) return NextResponse.redirect(`${origin}${next}`)

  const { data: { user } } = await supabase.auth.getUser()
  if (user?.email) {
    // Un échec d'envoi ne doit jamais bloquer la connexion.
    await sendWelcomeOnce(user.id, user.email).catch((err) => {
      console.error('[auth/callback] welcome:', err)
    })
  }

  return NextResponse.redirect(`${origin}${next}`)
}
