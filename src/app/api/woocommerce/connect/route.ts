import { NextRequest, NextResponse } from 'next/server'
import { WooCommerceClient, WooCommerceError, encryptCredentials } from '@/lib/woocommerce'
import { createClient } from '@/lib/supabase/server'
import { isPrivateHost } from '@/lib/security/private-host'

// POST /api/woocommerce/connect
// Body: { store_url, consumer_key, consumer_secret }
export async function POST(req: NextRequest) {
  try {
    // Authentification AVANT toute requête sortante vers l'URL fournie.
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

    const { store_url, consumer_key, consumer_secret } = await req.json()

    if (
      typeof store_url !== 'string' || !store_url
      || typeof consumer_key !== 'string' || !consumer_key
      || typeof consumer_secret !== 'string' || !consumer_secret
    ) {
      return NextResponse.json(
        { error: 'store_url, consumer_key et consumer_secret sont requis' },
        { status: 400 }
      )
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

    // Tester la connexion avant de sauvegarder — on ne contacte que l'origine.
    const client = new WooCommerceClient(parsedUrl.origin, consumer_key, consumer_secret)
    let storeInfo: { name: string; url: string; version: string }

    try {
      storeInfo = await client.ping()
    } catch (err) {
      console.error('[woocommerce/connect] ping', err)
      return NextResponse.json(
        { error: err instanceof WooCommerceError ? err.publicMessage : 'Connexion WooCommerce échouée' },
        { status: 422 }
      )
    }

    const encryptedToken = encryptCredentials(consumer_key, consumer_secret)

    const { data: store, error } = await supabase
      .from('stores')
      .upsert({
        user_id:      user.id,
        platform:     'woocommerce',
        store_url:    parsedUrl.origin,
        name:         storeInfo.name,
        access_token: encryptedToken,
      }, { onConflict: 'user_id,store_url' })
      .select()
      .single()

    if (error) throw error

    return NextResponse.json({
      success: true,
      data: {
        store_id:   store.id,
        store_name: storeInfo.name,
        store_url:  storeInfo.url,
        wc_version: storeInfo.version,
      },
    })
  } catch (err) {
    console.error('[woocommerce/connect]', err)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
