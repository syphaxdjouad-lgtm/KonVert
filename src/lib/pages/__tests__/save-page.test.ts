import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { changedElsewhere, keepThisVersion, newPageTarget, PageConflictError, savePageRow, saveSaleFields } from '../save-page'

type Call = { op: 'insert' | 'update'; id?: string; row: Record<string, unknown> }

/** Client Supabase minimal : chaque écriture attend sa réponse de `answers`. */
function fakeDb(answers: Array<() => Promise<{ data: unknown; error: { message: string; code?: string } | null }>>) {
  const calls: Call[] = []
  const next = () => (answers.shift() ?? (async () => ({ data: [{ id: 'x' }], error: null })))()
  const from = () => ({
    insert: (row: Record<string, unknown>) => {
      calls.push({ op: 'insert', row })
      return { select: () => ({ abortSignal: () => ({ single: next }) }) }
    },
    update: (row: Record<string, unknown>) => ({
      eq: (_: string, id: string) => {
        calls.push({ op: 'update', id, row })
        return { select: () => ({ abortSignal: next }) }
      },
    }),
  })
  return { client: { from } as unknown as SupabaseClient, calls }
}

const row = (title: string) => ({ title, html_content: '<p>', json_content: {} })
const create = async () => ({ user_id: 'u1', product_url: null })

describe('savePageRow', () => {
  it('0 ligne modifiée = échec, jamais « Sauvegardé »', async () => {
    const { client } = fakeDb([async () => ({ data: [], error: null })])
    await expect(savePageRow(client, newPageTarget('p1'), row('A'), create)).rejects.toThrow(/n’existe plus/)
  })

  it('erreur Supabase remontée', async () => {
    const { client } = fakeDb([async () => ({ data: null, error: { message: 'JWT expired' } })])
    await expect(savePageRow(client, newPageTarget('p1'), row('A'), create)).rejects.toThrow('JWT expired')
  })

  it('session absente : rien n’est écrit', async () => {
    const { client, calls } = fakeDb([])
    await expect(savePageRow(client, newPageTarget(), row('A'), async () => { throw new Error('session') })).rejects.toThrow('session')
    expect(calls).toEqual([])
  })

  it('modification pendant la création : une seule page, puis mise à jour', async () => {
    let created!: () => void
    const gate = new Promise<void>(resolve => { created = resolve })
    const { client, calls } = fakeDb([
      async () => { await gate; return { data: { id: 'p1' }, error: null } },
      async () => ({ data: [{ id: 'p1' }], error: null }),
    ])
    const target = newPageTarget()
    const first = savePageRow(client, target, row('créée'), create)
    const second = savePageRow(client, target, row('modifiée'), create)
    created()
    expect(await Promise.all([first, second])).toEqual(['p1', 'p1'])
    expect(calls.map(c => [c.op, c.row.title])).toEqual([['insert', 'créée'], ['update', 'modifiée']])
  })

  it('création coupée mais réussie côté serveur : même page, pas de doublon', async () => {
    const { client, calls } = fakeDb([
      async () => { throw new Error('timeout') },
      async () => ({ data: null, error: { message: 'duplicate key', code: '23505' } }),
      async () => ({ data: [{ id: 'x' }], error: null }),
    ])
    const target = newPageTarget()
    await expect(savePageRow(client, target, row('A'), create)).rejects.toThrow('timeout')
    const id = await savePageRow(client, target, row('B'), create)
    expect(calls.map(c => [c.op, c.op === 'insert' ? c.row.id : c.id, c.row.title])).toEqual([['insert', id, 'A'], ['insert', id, 'B'], ['update', id, 'B']])
  })

  it('création échouée : l’enregistrement suivant crée la page', async () => {
    const { client, calls } = fakeDb([
      async () => ({ data: null, error: { message: 'réseau' } }),
      async () => ({ data: { id: 'p2' }, error: null }),
    ])
    const target = newPageTarget()
    await expect(savePageRow(client, target, row('A'), create)).rejects.toThrow('réseau')
    expect(await savePageRow(client, target, row('A'), create)).toBe('p2')
    expect(calls.map(c => c.op)).toEqual(['insert', 'insert'])
  })

  it('deux pages : chacune écrit dans sa ligne', async () => {
    const { client, calls } = fakeDb([])
    const a = newPageTarget('A')
    const b = newPageTarget('B')
    await Promise.all([savePageRow(client, b, row('B'), create), savePageRow(client, a, row('A'), create)])
    expect(new Set(calls.map(c => `${c.id}:${c.row.title}`))).toEqual(new Set(['A:A', 'B:B']))
  })
})

/** Une ligne en base, avec `updated_at` changé à chaque écriture. */
function oneRowDb(initial: Record<string, unknown>) {
  const state = { row: { id: 'p1', updated_at: 't0', ...initial } as Record<string, unknown>, clock: 0, loseNextAnswer: false }
  const touch = (patch: Record<string, unknown>) => { state.row = { ...state.row, ...patch, updated_at: `t${++state.clock}` } }
  const from = () => ({
    select: () => ({ eq: () => ({ abortSignal: () => ({ maybeSingle: async () => ({ data: { ...state.row }, error: null }) }) }) }),
    update: (patch: Record<string, unknown>) => {
      const filters: [string, unknown][] = []
      const chain = {
        eq: (k: string, v: unknown) => { filters.push([k, v]); return chain },
        select: () => ({
          abortSignal: async () => {
            if (!filters.every(([k, v]) => state.row[k] === v)) return { data: [], error: null }
            touch(patch)
            if (state.loseNextAnswer) { state.loseNextAnswer = false; throw new Error('timeout') }
            return { data: [{ id: 'p1', updated_at: state.row.updated_at }], error: null }
          },
        }),
      }
      return chain
    },
  })
  return { client: { from } as unknown as SupabaseClient, state, touch }
}

describe('page ouverte dans deux onglets', () => {
  const stored = { title: 'A', html_content: '<p>', json_content: { b: 1, a: { d: 2, c: 3 } } }
  const open = (db: ReturnType<typeof oneRowDb>) => newPageTarget('p1', structuredClone(db.state.row) as never)

  it('le second onglet est averti, rien n’est écrasé', async () => {
    const db = oneRowDb(stored)
    const [one, two] = [open(db), open(db)]
    await savePageRow(db.client, one, row('onglet 1'), create)
    await expect(savePageRow(db.client, two, row('onglet 2'), create)).rejects.toBeInstanceOf(PageConflictError)
    await expect(savePageRow(db.client, two, row('onglet 2 encore'), create)).rejects.toBeInstanceOf(PageConflictError)
    expect(db.state.row.title).toBe('onglet 1')
  })

  it('choix du client : garder la version de cet onglet', async () => {
    const db = oneRowDb(stored)
    const [one, two] = [open(db), open(db)]
    await savePageRow(db.client, one, row('onglet 1'), create)
    await savePageRow(db.client, two, row('onglet 2'), create).catch(() => {})
    keepThisVersion(two)
    await savePageRow(db.client, two, row('onglet 2'), create)
    expect(db.state.row.title).toBe('onglet 2')
    // L'autre onglet est averti à son tour.
    await expect(savePageRow(db.client, one, row('onglet 1 bis'), create)).rejects.toBeInstanceOf(PageConflictError)
  })

  it('« garder celle-ci » ne vaut que pour la version vue, pas pour une troisième', async () => {
    const db = oneRowDb(stored)
    const [one, two] = [open(db), open(db)]
    await savePageRow(db.client, one, row('onglet 1'), create)
    await savePageRow(db.client, two, row('onglet 2'), create).catch(() => {})
    keepThisVersion(two)
    // Entre-temps (panne, hésitation), l'autre onglet enregistre encore.
    await savePageRow(db.client, one, row('onglet 1 bis'), create)
    await expect(savePageRow(db.client, two, row('onglet 2'), create)).rejects.toBeInstanceOf(PageConflictError)
    expect(db.state.row.title).toBe('onglet 1 bis')
  })

  it('« garder celle-ci » puis panne : la version de l’autre onglet n’est pas prise pour la sienne', async () => {
    const db = oneRowDb(stored)
    const [one, two] = [open(db), open(db)]
    await savePageRow(db.client, one, row('onglet 1'), create)
    await savePageRow(db.client, two, row('onglet 2'), create).catch(() => {})
    keepThisVersion(two)
    // Panne : l'enregistrement choisi n'a pas lieu. La base garde l'autre version.
    expect(await changedElsewhere(db.client, two)).toBe(true)
    // Une visite et un réglage de vente ne reposent pas la question déjà tranchée.
    db.touch({ views: 3 })
    await saveSaleFields(db.client, two, { buy_url: 'https://a.fr/' })
    expect(await changedElsewhere(db.client, two)).toBe(true)
    db.touch({ views: 4 })
    await savePageRow(db.client, two, row('onglet 2'), create)
    expect(db.state.row.title).toBe('onglet 2')
    expect(await changedElsewhere(db.client, two)).toBe(false)
  })

  it('« garder celle-ci », écrit malgré l’absence de réponse : aucune alerte', async () => {
    const db = oneRowDb(stored)
    const [one, two] = [open(db), open(db)]
    await savePageRow(db.client, one, row('onglet 1'), create)
    await savePageRow(db.client, two, row('onglet 2'), create).catch(() => {})
    keepThisVersion(two)
    db.state.loseNextAnswer = true
    await savePageRow(db.client, two, row('onglet 2'), create).catch(() => {})
    expect(await changedElsewhere(db.client, two)).toBe(false)
    await savePageRow(db.client, two, row('onglet 2 bis'), create)
    expect(db.state.row.title).toBe('onglet 2 bis')
  })

  it('enregistrements à la suite dans le même onglet : aucun faux conflit', async () => {
    const db = oneRowDb(stored)
    const target = open(db)
    for (const title of ['1', '2', '3']) await savePageRow(db.client, target, row(title), create)
    expect(db.state.row.title).toBe('3')
  })

  it('publication ou visite entre-temps (contenu inchangé) : aucun faux conflit', async () => {
    const db = oneRowDb(stored)
    const target = open(db)
    db.touch({ views: 12, status: 'published', json_content: { a: { c: 3, d: 2 }, b: 1 } })
    await savePageRow(db.client, target, row('B'), create)
    expect(db.state.row).toMatchObject({ title: 'B', views: 12, status: 'published' })
  })

  it('visites comptées sans arrêt pendant l’enregistrement : jamais un conflit', async () => {
    for (const visits of [5, 1000]) {
      const db = oneRowDb(stored)
      const target = open(db)
      let left = visits
      const from = db.client.from.bind(db.client)
      // Une visite change la date juste avant chaque écriture.
      const busy = { from: (table: string) => {
        const query = from(table) as unknown as { update: (r: object) => unknown }
        const update = query.update.bind(query)
        query.update = (r) => { if (left-- > 0) db.state.row.updated_at = `visite-${left}`; return update(r) }
        return query
      } } as unknown as SupabaseClient
      const saved = savePageRow(busy, target, row('B'), create)
      if (visits === 5) expect(await saved).toBe('p1')
      else await expect(saved).rejects.toThrow(/très sollicitée/)
    }
  })

  it('réponse perdue après une écriture réussie : l’essai suivant n’est pas un conflit', async () => {
    const db = oneRowDb(stored)
    const target = open(db)
    db.state.loseNextAnswer = true
    await expect(savePageRow(db.client, target, row('B'), create)).rejects.toThrow('timeout')
    await savePageRow(db.client, target, row('C'), create)
    expect(db.state.row.title).toBe('C')
  })

  it('lien d’achat seul : ajouté à la version en base, sans masquer le conflit à venir', async () => {
    const db = oneRowDb(stored)
    const [one, two] = [open(db), open(db)]
    await savePageRow(db.client, one, row('onglet 1'), create)
    await saveSaleFields(db.client, two, { buy_url: 'https://a.fr/' })
    expect(db.state.row).toMatchObject({ title: 'onglet 1', html_content: '<p>', json_content: { buy_url: 'https://a.fr/' } })
    await expect(savePageRow(db.client, two, row('onglet 2'), create)).rejects.toBeInstanceOf(PageConflictError)
  })

  it('lien d’achat puis page entière dans le même onglet : aucun faux conflit', async () => {
    const db = oneRowDb(stored)
    const target = open(db)
    await saveSaleFields(db.client, target, { buy_url: 'https://a.fr/' })
    expect(db.state.row.json_content).toEqual({ ...stored.json_content, buy_url: 'https://a.fr/' })
    await savePageRow(db.client, target, row('B'), create)
    expect(db.state.row.title).toBe('B')
  })
})
