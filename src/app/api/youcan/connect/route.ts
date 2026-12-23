import { NextRequest, NextResponse } from 'next/server'
import { YouCanClient, encryptYouCanToken } from '@/lib/youcan'
import { createClient } from '@/lib/supabase/server'
import { addressTakenError } from '@/lib/utils/store-address'

// POST /api/youcan/connect
// Body: { api_token, store_name? }
export async function POST(req: NextRequest) {
  try {
    const { api_token, store_name } = await req.json()

    if (!api_token) {
      return NextResponse.json({ error: 'api_token requis' }, { status: 400 })
    }

    // Authentification Supabase
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })

    // Tester le token avant de sauvegarder
    const client = new YouCanClient(api_token)
    let storeInfo: { id: string; name: string; url: string }

    try {
      storeInfo = await client.ping()
    } catch (err) {
      console.error('[youcan/connect] ping', err)
      return NextResponse.json({ error: 'Connexion YouCan échouée — vérifie le token API' }, { status: 422 })
    }

    const encryptedToken = encryptYouCanToken(api_token)
    const resolvedName   = store_name || storeInfo.name || 'Ma boutique YouCan'
    const resolvedUrl    = storeInfo.url || `youcan-store-${storeInfo.id}`

    // L'upsert remplacerait la boutique d'une autre plateforme à cette adresse.
    const { data: others, error: findErr } = await supabase
      .from('stores')
      .select('platform')
      .eq('user_id', user.id)
      .eq('store_url', resolvedUrl)
      .neq('platform', 'youcan')
      .limit(1)
    if (findErr) throw findErr
    if (others?.[0]) return NextResponse.json({ error: addressTakenError(others[0].platform) }, { status: 409 })

    const { data: store, error } = await supabase
      .from('stores')
      .upsert({
        user_id:      user.id,
        platform:     'youcan',
        store_url:    resolvedUrl,
        name:         resolvedName,
        access_token: encryptedToken,
      }, { onConflict: 'user_id,store_url' })
      .select()
      .single()

    if (error) throw error

    return NextResponse.json({
      success: true,
      data: {
        store_id:   store.id,
        store_name: resolvedName,
        store_url:  resolvedUrl,
      },
    })
  } catch (err) {
    console.error('[youcan/connect]', err)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
