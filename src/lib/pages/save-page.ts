import type { SupabaseClient } from '@supabase/supabase-js'
import { v4 as uuidv4 } from 'uuid'

// Enregistrement d'une page depuis le navigateur (RLS). Trois garanties :
// - une destination par page ouverte (PageTarget), jamais l'identifiant courant
//   de l'écran : un enregistrement tardif de A ne peut pas viser B ;
// - succès seulement si une ligne a vraiment été écrite ;
// - une version enregistrée ailleurs (autre onglet) n'est jamais écrasée sans
//   l'accord du client : PageConflictError.

export interface PageTarget {
  id: string | null
  /** Identifiant de la page à créer, choisi ici : une création dont la réponse
   *  s'est perdue est retrouvée au nouvel essai, jamais doublée. */
  newId: string
  /** Écritures en file : une seule à la fois, dans l'ordre demandé. */
  tail: Promise<unknown>
  /** `updated_at` de la version connue de cet écran ; null : pas de contrôle. */
  version: string | null
  /** Contenus lus ou envoyés par cet écran, dont ceux sans réponse reçue. */
  known: string[]
  /** Version venue d'ailleurs, montrée au client par le dernier conflit. */
  conflict?: { version: string; key: string }
  /** La même, une fois que le client a choisi de la remplacer. Elle reste celle
   *  d'un autre onglet tant que l'enregistrement n'a pas réussi. */
  accepted?: { version: string; key: string }
}

export class PageConflictError extends Error {
  constructor() {
    super('Cette page a été modifiée dans un autre onglet. Rien n’a été écrasé.')
    this.name = 'PageConflictError'
  }
}

export interface PageRow {
  title: string
  html_content: string
  json_content: Record<string, unknown>
}

export type NewPageFields = { user_id: string; product_url: string | null }

export const SAVE_TIMEOUT_MS = 20_000

/** `opened` : ligne telle que lue à l'ouverture de la page. */
export function newPageTarget(id: string | null = null, opened?: Content & { updated_at?: string | null }): PageTarget {
  return {
    id,
    newId: uuidv4(),
    tail: Promise.resolve(),
    version: opened?.updated_at ?? null,
    known: opened ? [contentKey(opened)] : [],
  }
}

/**
 * Le client choisit la version de cet écran : elle remplacera celle du conflit,
 * et elle seule. Une troisième version, arrivée depuis, redemandera.
 */
export function keepThisVersion(target: PageTarget): void {
  if (!target.conflict) return
  target.accepted = target.conflict
  target.conflict = undefined
}

type Content = { title: string | null; html_content: string | null; json_content: unknown }

// Postgres rend les clés JSON dans un autre ordre que celui envoyé.
function contentKey({ title, html_content, json_content }: Content): string {
  const sorted = (_: string, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value
  return JSON.stringify([title, html_content, json_content ?? null], sorted)
}

function written(target: PageTarget, row: PageRow, updatedAt: unknown): void {
  target.version = typeof updatedAt === 'string' ? updatedAt : null
  target.known = [contentKey(row)]
  target.accepted = undefined
}

/**
 * La ligne a changé depuis `version`. Une publication ou une visite change sa
 * date sans toucher au contenu : dans ce cas, on repart de sa nouvelle date.
 */
async function refreshVersion(supabase: SupabaseClient, target: PageTarget, id: string, signal: AbortSignal): Promise<void> {
  const data = await readRow(supabase, id, signal)
  const key = contentKey(data)
  if (key === target.accepted?.key) {
    target.accepted = { version: data.updated_at, key }
    return
  }
  if (!target.known.includes(key)) {
    target.conflict = { version: data.updated_at, key }
    throw new PageConflictError()
  }
  target.version = data.updated_at
  target.accepted = undefined
}

/**
 * true si la page en base n'est plus celle de cet écran. Une visite ou une
 * publication change la date sans toucher au contenu : ce n'en est pas un cas.
 */
export async function changedElsewhere(supabase: SupabaseClient, target: PageTarget, timeoutMs = SAVE_TIMEOUT_MS): Promise<boolean> {
  await target.tail.catch(() => {})
  // Page tout juste générée par le serveur : aucun contenu à comparer.
  if (!target.id || target.known.length === 0) return false
  const data = await readRow(supabase, target.id, AbortSignal.timeout(timeoutMs))
  return data.updated_at !== target.version && !target.known.includes(contentKey(data))
}

async function readRow(supabase: SupabaseClient, id: string, signal: AbortSignal): Promise<Content & { updated_at: string }> {
  const { data, error } = await supabase
    .from('pages')
    .select('title, html_content, json_content, updated_at')
    .eq('id', id)
    .abortSignal(signal)
    .maybeSingle()
  if (error) throw new Error(`Sauvegarde échouée : ${error.message}`)
  if (!data) throw new Error(PAGE_GONE)
  return data
}

// Chaque visite comptée change la date de la ligne : une page très visitée peut
// demander plusieurs essais, sans qu'il y ait de conflit.
const MAX_ATTEMPTS = 10
const SAVE_BUSY = 'Sauvegarde échouée : la page est très sollicitée en ce moment. Réessaie dans un instant.'
const PAGE_GONE = 'Sauvegarde échouée : cette page n’existe plus, ou ta session a expiré. Reconnecte-toi puis réessaie.'

/** Réglages de vente, indépendants du contenu de la page. */
export type SaleFields = { buy_url?: string; buy_buttons?: Record<string, boolean> }

/**
 * Enregistre les réglages de vente seuls : ils sont ajoutés aux données déjà en
 * base, sans envoyer ni titre ni HTML. Le contenu de la page ne peut pas
 * changer, même s'il a été modifié ailleurs entre-temps.
 */
export function saveSaleFields(supabase: SupabaseClient, target: PageTarget, fields: SaleFields, timeoutMs = SAVE_TIMEOUT_MS): Promise<void> {
  const run = target.tail.catch(() => {}).then(() => writeSaleFields(supabase, target, fields, AbortSignal.timeout(timeoutMs)))
  target.tail = run
  run.catch(() => {})
  return run
}

async function writeSaleFields(supabase: SupabaseClient, target: PageTarget, fields: SaleFields, signal: AbortSignal): Promise<void> {
  const id = target.id
  if (!id) throw new Error(PAGE_GONE)
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const current = await readRow(supabase, id, signal)
    const stored = current.json_content
    const json_content = { ...(stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}), ...fields }
    // Une version venue d'ailleurs reste inconnue de cet écran : son prochain
    // enregistrement complet devra encore demander.
    const seen = target.known.includes(contentKey(current))
    const accepted = contentKey(current) === target.accepted?.key
    if (seen) target.known.push(contentKey({ ...current, json_content }))
    const byId = supabase.from('pages').update({ json_content }).eq('id', id)
    const { data, error } = await (current.updated_at ? byId.eq('updated_at', current.updated_at) : byId)
      .select('id, updated_at')
      .abortSignal(signal)
    if (error) throw new Error(`Sauvegarde échouée : ${error.message}`)
    if (data?.length) {
      if (seen && target.version) target.version = data[0]!.updated_at ?? null
      if (accepted) target.accepted = { version: data[0]!.updated_at, key: contentKey({ ...current, json_content }) }
      return
    }
  }
  throw new Error(SAVE_BUSY)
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
    const id = target.id
    const key = contentKey(row)
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const byId = supabase.from('pages').update(row).eq('id', id)
      const version = target.accepted?.version ?? target.version
      const { data, error } = await (version ? byId.eq('updated_at', version) : byId)
        .select('id, updated_at')
        .abortSignal(signal)
        .then((res) => res, (err) => {
          target.known.push(key) // peut-être écrit malgré l'absence de réponse
          throw err
        })
      if (error) {
        target.known.push(key)
        throw new Error(`Sauvegarde échouée : ${error.message}`)
      }
      if (data?.length) {
        written(target, row, data[0]!.updated_at)
        return id
      }
      // 0 ligne = modifiée entre-temps, supprimée ailleurs ou session expirée :
      // rien n'est écrit.
      if (!version) throw new Error(PAGE_GONE)
      await refreshVersion(supabase, target, id, signal)
    }
    // Contenu vérifié inchangé à chaque essai : ce n'est pas un conflit.
    throw new Error(SAVE_BUSY)
  }
  const { data, error } = await supabase
    .from('pages')
    .insert({ ...row, ...create, id: target.newId, status: 'draft' })
    .select('id, updated_at')
    .abortSignal(signal)
    .single()
  if (error?.code === '23505') {
    // Déjà créée par un essai précédent : on y écrit la dernière version.
    target.id = target.newId
    return write(supabase, target, row, create, timeoutMs)
  }
  if (error || !data?.id) throw new Error(`Sauvegarde échouée : ${error?.message ?? 'aucune ligne créée'}`)
  target.id = data.id as string
  written(target, row, data.updated_at)
  return target.id
}
