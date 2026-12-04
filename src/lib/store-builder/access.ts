// Store Builder — wiring serveur du gating (session Supabase + plan user).
// Logique de décision pure dans ./flag.ts. Server-only : importe
// next/headers via le client Supabase serveur — ne jamais importer depuis
// un composant client.

import { NextResponse } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import type { PlanType } from '@/types'
import {
  canConnectShop,
  hasStoreBuilderAdmins,
  isStoreBuilderEnabled,
  resolveStoreBuilderAccess,
  type StoreBuilderAccess,
} from './flag'

export type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>

export interface StoreBuilderSession {
  access: StoreBuilderAccess
  userId: string | null
  // User vérifié côté serveur (`auth.getUser()`), null si aucune session OU
  // si le court-circuit "flag OFF sans admin" a évité l'appel Auth.
  user: User | null
  // Client session déjà instancié : les routes le réutilisent au lieu de
  // relire les cookies et revalider le JWT une 2e fois. null si court-circuit.
  supabase: ServerSupabaseClient | null
  // true si Supabase Auth a réellement été interrogé : distingue "module
  // fermé à tous" (false) de "module ouvert mais pas de session" (true).
  authChecked: boolean
}

export async function getStoreBuilderSession(): Promise<StoreBuilderSession> {
  // Court-circuit sans I/O : flag OFF et aucun admin configuré → personne
  // n'a accès, inutile de payer un aller-retour Supabase Auth.
  if (!isStoreBuilderEnabled() && !hasStoreBuilderAdmins()) {
    return { access: { kind: 'hidden' }, userId: null, user: null, supabase: null, authChecked: false }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { access: { kind: 'hidden' }, userId: null, user: null, supabase, authChecked: true }

  const preAccess = resolveStoreBuilderAccess({ email: user.email, plan: null })
  // Admin (granted) ou flag OFF (hidden) : le plan ne change rien.
  if (preAccess.kind !== 'upgrade') {
    return { access: preAccess, userId: user.id, user, supabase, authChecked: true }
  }

  const { data: profile } = await supabase
    .from('users')
    .select('plan')
    .eq('id', user.id)
    .maybeSingle<{ plan: PlanType }>()

  return {
    access: resolveStoreBuilderAccess({ email: user.email, plan: profile?.plan }),
    userId: user.id,
    user,
    supabase,
    authChecked: true,
  }
}

const notFoundJson = () =>
  NextResponse.json({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, { status: 404 })

// Routes publiques (snippet thème, events) : aucune session user, gating sur
// le seul flag global. Renvoie la 404 à retourner, ou null.
// Le webhook orders-paid ne l'utilise PAS : il doit répondre 200 même flag
// OFF, sinon Shopify retente puis désactive l'abonnement.
export function guardStoreBuilderPublicRoute(): NextResponse | null {
  return isStoreBuilderEnabled() ? null : notFoundJson()
}

type GrantedAccess = Extract<StoreBuilderAccess, { kind: 'granted' }>
type VisibleAccess = Exclude<StoreBuilderAccess, { kind: 'hidden' }>

// - hidden : module fermé pour ce user (ou pour tous) ;
// - unauthenticated : module potentiellement ouvert mais aucune session
//   (ex. callback OAuth revenu sur un navigateur déconnecté) ;
// - plan_required : session OK, plan sans Store Builder.
export type StoreBuilderGuardFailure = 'hidden' | 'unauthenticated' | 'plan_required'

export type StoreBuilderUserGuard<A extends VisibleAccess = GrantedAccess> =
  | { ok: true; access: A; userId: string; user: User; supabase: ServerSupabaseClient }
  | { ok: false; reason: StoreBuilderGuardFailure; response: NextResponse }

// Routes dashboard (user loggé). Par défaut exige un plan éligible ;
// `allowUpgrade` laisse passer un user sans plan éligible (ex. revoke :
// un Pro redescendu en Starter doit pouvoir déconnecter sa boutique).
// Le guard renvoie le user ET le client Supabase de la session : les routes
// ne rappellent pas `auth.getUser()` (un seul aller-retour Auth par requête).
export async function guardStoreBuilderUserRoute(): Promise<StoreBuilderUserGuard>
export async function guardStoreBuilderUserRoute(opts: { allowUpgrade: true }): Promise<StoreBuilderUserGuard<VisibleAccess>>
export async function guardStoreBuilderUserRoute(
  opts: { allowUpgrade?: boolean } = {},
): Promise<StoreBuilderUserGuard<VisibleAccess>> {
  const { access, user, supabase, authChecked } = await getStoreBuilderSession()

  // Pas de session : 404 (on ne révèle pas l'existence du module tant qu'il
  // n'est pas ouvert ; quand il l'est, le proxy renvoie déjà les non-loggés
  // vers /login sur le dashboard). `reason` permet au callback OAuth de
  // rediriger vers /login à la place.
  if (!user || !supabase) {
    return { ok: false, reason: authChecked ? 'unauthenticated' : 'hidden', response: notFoundJson() }
  }
  if (access.kind === 'hidden') return { ok: false, reason: 'hidden', response: notFoundJson() }

  if (access.kind === 'upgrade' && !opts.allowUpgrade) {
    return {
      ok: false,
      reason: 'plan_required',
      response: NextResponse.json(
        { ok: false, error: { code: 'PLAN_REQUIRED', message: 'Le Store Builder est inclus à partir du plan Pro.' } },
        { status: 403 },
      ),
    }
  }

  return { ok: true, access, userId: user.id, user, supabase }
}

// Quota de boutiques (PLAN_LIMITS[plan].storeBuilderStores) appliqué au
// connect (UX : échec avant le détour Shopify) ET au callback (point
// d'écriture autoritatif, avant l'échange de token). Lecture via le client
// session (RLS "auth.uid() = user_id") — celui du guard si fourni.
export async function canUserConnectShop(
  userId: string,
  maxStores: number,
  shop: string,
  supabase?: ServerSupabaseClient,
): Promise<boolean> {
  const client = supabase ?? (await createClient())
  const { data, error } = await client
    .from('shopify_store_connections')
    .select('shop_domain')
    .eq('user_id', userId)
  if (error) throw error
  const connectedShops = ((data ?? []) as { shop_domain: string }[]).map((r) => r.shop_domain)
  return canConnectShop({ maxStores, connectedShops, shop })
}
