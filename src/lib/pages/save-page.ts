import type { SupabaseClient } from '@supabase/supabase-js'
import { v4 as uuidv4 } from 'uuid'

// Enregistrement d'une page depuis le navigateur (RLS). Deux garanties :
// - une destination par page ouverte (PageTarget), jamais l'identifiant courant
//   de l'écran : un enregistrement tardif de A ne peut pas viser B ;
// - succès seulement si une ligne a vraiment été écrite.

export interface PageTarget {
  id: string | null
  /** Identifiant de la page à créer, choisi ici : une création dont la réponse
   *  s'est perdue est retrouvée au nouvel essai, jamais doublée. */
  newId: string
  /** Écritures en file : une seule à la fois, dans l'ordre demandé. */
  tail: Promise<unknown>
}

export interface PageRow {
  title: string
  html_content: string
  json_content: Record<string, unknown>
}

export type NewPageFields = { user_id: string; product_url: string | null }

export const SAVE_TIMEOUT_MS = 20_000

export function newPageTarget(id: string | null = null): PageTarget {
  return { id, newId: uuidv4(), tail: Promise.resolve() }
}

export function savePageRow(
  supabase: SupabaseClient,
  target: PageTarget,
  row: PageRow,
  /** Lu dans la file : la place est prise avant toute attente (session). */
  create: () => Promise<NewPageFields>,
  timeoutMs = SAVE_TIMEOUT_MS,
): Promise<string> {
  const run = target.tail.catch(() => {}).then(async () => write(supabase, target, row, await create(), timeoutMs))
  target.tail = run
  run.catch(() => {}) // l'erreur est rendue à l'appelant, pas « unhandled »
  return run
}

async function write(supabase: SupabaseClient, target: PageTarget, row: PageRow, create: NewPageFields, timeoutMs: number): Promise<string> {
  const signal = AbortSignal.timeout(timeoutMs)
  if (target.id) {
    const { data, error } = await supabase
      .from('pages')
      .update(row)
      .eq('id', target.id)
      .select('id')
      .abortSignal(signal)
    if (error) throw new Error(`Sauvegarde échouée : ${error.message}`)
    // 0 ligne = page supprimée ailleurs ou session expirée : rien n'est écrit.
    if (!data || data.length === 0) {
      throw new Error('Sauvegarde échouée : cette page n’existe plus, ou ta session a expiré. Reconnecte-toi puis réessaie.')
    }
    return target.id
  }
  const { data, error } = await supabase
    .from('pages')
    .insert({ ...row, ...create, id: target.newId, status: 'draft' })
    .select('id')
    .abortSignal(signal)
    .single()
  if (error?.code === '23505') {
    // Déjà créée par un essai précédent : on y écrit la dernière version.
    target.id = target.newId
    return write(supabase, target, row, create, timeoutMs)
  }
  if (error || !data?.id) throw new Error(`Sauvegarde échouée : ${error?.message ?? 'aucune ligne créée'}`)
  target.id = data.id as string
  return target.id
}
