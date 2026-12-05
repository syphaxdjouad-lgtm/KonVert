import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const PAGE_ID = '72cc3484-34e3-48a0-84dc-05d236fed599'
const USER_ID = 'u-owner'

const state: {
  user: { id: string } | null
  page: { id: string; user_id: string } | null
  deleteError: { message: string } | null
  deleteCalls: Array<Array<[string, string]>>
  allowed: boolean
} = { user: null, page: null, deleteError: null, deleteCalls: [], allowed: true }

vi.mock('@/lib/security/ratelimit', () => ({
  rateLimitAsync: vi.fn(async () => ({ allowed: state.allowed, remaining: 1, retryAfterMs: 1000 })),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: state.page, error: null }) }),
      }),
      delete: () => {
        const filters: Array<[string, string]> = []
        state.deleteCalls.push(filters)
        const q = {
          eq: (col: string, val: string): unknown => {
            filters.push([col, val])
            return filters.length >= 2 ? Promise.resolve({ error: state.deleteError }) : q
          },
        }
        return q
      },
    }),
  }),
}))

const { DELETE } = await import('./route')

function call(id = PAGE_ID) {
  return DELETE(new NextRequest(`http://localhost/api/pages/${id}`, { method: 'DELETE' }), {
    params: Promise.resolve({ id }),
  })
}

beforeEach(() => {
  state.user = { id: USER_ID }
  state.page = { id: PAGE_ID, user_id: USER_ID }
  state.deleteError = null
  state.deleteCalls = []
  state.allowed = true
})

describe('DELETE /api/pages/:id', () => {
  it('401 sans session', async () => {
    state.user = null
    const res = await call()
    expect(res.status).toBe(401)
    expect(state.deleteCalls).toHaveLength(0)
  })

  it("404 si l'id n'est pas un UUID", async () => {
    const res = await call('not-a-uuid')
    expect(res.status).toBe(404)
    expect(state.deleteCalls).toHaveLength(0)
  })

  it("404 si la page n'existe pas (ou est masquée par RLS)", async () => {
    state.page = null
    const res = await call()
    expect(res.status).toBe(404)
    expect(state.deleteCalls).toHaveLength(0)
  })

  it('404 si la page appartient à un autre utilisateur', async () => {
    state.page = { id: PAGE_ID, user_id: 'someone-else' }
    const res = await call()
    expect(res.status).toBe(404)
    expect(state.deleteCalls).toHaveLength(0)
  })

  it('429 au-delà du rate limit', async () => {
    state.allowed = false
    const res = await call()
    expect(res.status).toBe(429)
    expect(state.deleteCalls).toHaveLength(0)
  })

  it('200 et suppression filtrée par id ET user_id', async () => {
    const res = await call()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, id: PAGE_ID })
    expect(state.deleteCalls).toEqual([[['id', PAGE_ID], ['user_id', USER_ID]]])
  })

  it('500 si la base refuse la suppression', async () => {
    state.deleteError = { message: 'boom' }
    const res = await call()
    expect(res.status).toBe(500)
  })
})
