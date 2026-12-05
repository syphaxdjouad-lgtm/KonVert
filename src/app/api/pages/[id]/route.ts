import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { rateLimitAsync } from '@/lib/security/ratelimit'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// DELETE /api/pages/:id — suppression définitive d'une page de l'utilisateur.
// Le crédit n'est pas rendu : il est consommé à la génération (compteur
// users.pages_used_this_month, indépendant du nombre de lignes pages).
// Dépendances : analytics_events et ab_tests (→ ab_variants) sont en
// ON DELETE CASCADE dans le schéma. Une page déjà publiée sur Shopify /
// WooCommerce / YouCan reste en ligne chez la plateforme.
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }

  // Même réponse pour un id mal formé ou une page d'un autre compte :
  // on ne révèle pas l'existence des pages des autres utilisateurs.
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'Page introuvable' }, { status: 404 })
  }

  const rl = await rateLimitAsync(`pages-delete:${user.id}`, 30, 60_000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Trop de suppressions. Réessaie dans une minute.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil(rl.retryAfterMs / 1000)) } }
    )
  }

  try {
    // RLS masque déjà les pages des autres ; le contrôle explicite protège
    // contre une politique mal configurée.
    const { data: page, error: readError } = await supabase
      .from('pages')
      .select('id, user_id')
      .eq('id', id)
      .maybeSingle()

    if (readError) throw readError
    if (!page || page.user_id !== user.id) {
      return NextResponse.json({ error: 'Page introuvable' }, { status: 404 })
    }

    const { error: deleteError } = await supabase
      .from('pages')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id)

    if (deleteError) throw deleteError

    return NextResponse.json({ ok: true, id })
  } catch (err) {
    console.error('[pages/delete]', err instanceof Error ? err.message : err)
    return NextResponse.json(
      { error: 'Suppression impossible. Réessaie dans un instant.' },
      { status: 500 }
    )
  }
}
