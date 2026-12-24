import { NextRequest, NextResponse } from 'next/server'
import { WooCommerceClient, WooCommerceError, encryptCredentials, decryptCredentials, isLegacyWooKey, WooApiMissingError, wordpressBases } from '@/lib/woocommerce'
import { createClient } from '@/lib/supabase/server'
import { isPrivateHost } from '@/lib/security/private-host'
import { addressTakenError } from '@/lib/utils/store-address'

// POST /api/woocommerce/connect
// Body: { store_url, username, application_password }
export async function POST(req: NextRequest) {
  try {
    // Authentification AVANT toute requête sortante vers l'URL fournie.
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

    const body = await req.json().catch(() => null) as Record<string, unknown> | null
    const field = (key: string) => (typeof body?.[key] === 'string' ? (body[key] as string).trim() : '')
    const store_url = field('store_url')
    const username  = field('username')
    const password  = field('application_password')

    if (!store_url || !username || !password) {
      return NextResponse.json(
        { error: 'Adresse du store, identifiant WordPress et mot de passe d\'application requis' },
        { status: 400 }
      )
    }
    if (isLegacyWooKey(username) || password.startsWith('cs_')) {
      return NextResponse.json(
        { error: 'Ce sont des clés WooCommerce : elles ne permettent pas de publier une page. Utilise ton identifiant WordPress et un mot de passe d\'application.' },
        { status: 400 }
      )
    }
    if (username.includes(':')) {
      return NextResponse.json({ error: 'Identifiant WordPress invalide' }, { status: 400 })
    }

    // Valider le format de l'URL
    let parsedUrl: URL
    try {
      parsedUrl = new URL(store_url)
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error()
    } catch {
      return NextResponse.json({ error: 'URL du store invalide' }, { status: 400 })
    }

    // Filtre rapide ; la validation complète (DNS + IP au connect + chaque
    // redirection) est faite par le client WooCommerce.
    if (isPrivateHost(parsedUrl.hostname) || parsedUrl.username || parsedUrl.password) {
      return NextResponse.json({ error: 'URL du store invalide' }, { status: 400 })
    }

    // WordPress only accepts application passwords over https, and the login
    // must never travel in clear text.
    if (parsedUrl.protocol !== 'https:') {
      return NextResponse.json({ error: 'Le store doit être en https:// pour être connecté' }, { status: 400 })
    }

    // Vérifier l'accès avant de sauvegarder. WordPress peut être dans un
    // sous-dossier : l'adresse saisie d'abord, puis la racine du même site.
    let storeUrl = parsedUrl.origin
    try {
      const bases = wordpressBases(parsedUrl)
      for (const [i, base] of bases.entries()) {
        try {
          await new WooCommerceClient(base, username, password).checkAccess()
          storeUrl = base
          break
        } catch (err) {
          if (!(err instanceof WooApiMissingError) || i === bases.length - 1) throw err
        }
      }
    } catch (err) {
      console.error('[woocommerce/connect] access', err)
      return NextResponse.json(
        { error: err instanceof WooCommerceError ? err.publicMessage : 'Connexion WordPress échouée' },
        { status: 422 }
      )
    }

    // One store per user and address (unique index). Look the row up instead
    // of upserting: reconnecting keeps the store id its pages point to, and
    // never replaces a store of another platform.
    const access_token = encryptCredentials(username, password)
    const save = async () => {
      const { data: known, error: findErr } = await supabase
        .from('stores')
        .select('id, platform')
        .eq('user_id', user.id)
        .eq('store_url', storeUrl)
        .limit(10)
      if (findErr) throw findErr
      const existing = known?.find((row) => row.platform === 'woocommerce')
      const other = known?.find((row) => row.platform !== 'woocommerce')
      if (!existing && other) return { taken: other.platform as string }
      return existing
        ? await supabase.from('stores').update({ access_token }).eq('id', existing.id).eq('user_id', user.id).select('id, name').single()
        : await supabase.from('stores').insert({
            user_id: user.id, platform: 'woocommerce', store_url: storeUrl, name: storeUrl.replace('https://', ''), access_token,
          }).select('id, name').single()
    }
    let saved = await save()
    // Added by another request in between: that row is now the one to update.
    if ('error' in saved && saved.error?.code === '23505') saved = await save()
    if ('taken' in saved) return NextResponse.json({ error: addressTakenError(saved.taken) }, { status: 409 })
    const { data: store, error } = saved
    if (error) throw error

    return NextResponse.json({
      success: true,
      data: { store_id: store.id, store_name: store.name, store_url: storeUrl },
    })
  } catch (err) {
    console.error('[woocommerce/connect]', err)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}

// GET /api/woocommerce/connect
// Ids of the stores that must be reconnected before publishing.
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

  const { data, error } = await supabase
    .from('stores')
    .select('id, access_token')
    .eq('user_id', user.id)
    .eq('platform', 'woocommerce')
  if (error) {
    console.error('[woocommerce/connect] list', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }

  const reconnect = (data ?? []).filter(({ access_token }) => {
    try {
      return isLegacyWooKey(decryptCredentials(access_token).username)
    } catch {
      return true
    }
  }).map(({ id }) => id)
  return NextResponse.json({ reconnect })
}
