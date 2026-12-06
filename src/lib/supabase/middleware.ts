import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { loginRedirectPath, safeNextPath } from '@/lib/security/safe-next-path'

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  // Protéger les routes dashboard
  if (
    !user &&
    request.nextUrl.pathname.startsWith('/dashboard')
  ) {
    // Garde la destination demandée : le login y renvoie après connexion
    // (validée par safeNextPath des deux côtés, jamais d'open redirect).
    const { pathname, search } = request.nextUrl
    return NextResponse.redirect(new URL(loginRedirectPath(pathname + search), request.url))
  }

  // Rediriger les users connectés loin du login/signup
  if (
    user &&
    (request.nextUrl.pathname === '/login' ||
      request.nextUrl.pathname === '/signup')
  ) {
    const target = safeNextPath(request.nextUrl.searchParams.get('next'))
    return NextResponse.redirect(new URL(target, request.url))
  }

  return supabaseResponse
}
