import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { newPageTarget, savePageRow } from '../save-page'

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
