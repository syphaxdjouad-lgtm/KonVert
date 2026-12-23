import { beforeEach, describe, it, expect, vi } from 'vitest'

const m = vi.hoisted(() => ({ safeFetch: vi.fn() }))
vi.mock('@/lib/security/safe-fetch', () => ({ safeFetch: m.safeFetch }))

import { buyLinkWarning } from '../buy-link-check'

const page = (buy_url?: unknown) => ({ json_content: { buy_url } })
beforeEach(() => { m.safeFetch.mockReset() })

describe('buyLinkWarning', () => {
  it.each([404, 410])('produit supprimé (%i) : avertit', async (status) => {
    m.safeFetch.mockResolvedValue(new Response('', { status }))
    expect(await buyLinkWarning(page('https://shop.example.com/p'))).toMatch(/lien d’achat.*introuvable/)
  })

  it.each([200, 401, 403, 429, 503])('réponse %i : rien d’affirmé', async (status) => {
    m.safeFetch.mockResolvedValue(new Response('', { status }))
    expect(await buyLinkWarning(page('https://shop.example.com/p'))).toBeNull()
  })

  it('site injoignable ou lent : rien d’affirmé', async () => {
    m.safeFetch.mockRejectedValue(new Error('timeout'))
    expect(await buyLinkWarning(page('https://shop.example.com/p'))).toBeNull()
  })

  it('lien absent ou refusé : aucune requête', async () => {
    for (const url of [undefined, 'http://shop.example.com/p', 'https://localhost/p']) expect(await buyLinkWarning(page(url))).toBeNull()
    expect(await buyLinkWarning({ json_content: null })).toBeNull()
    expect(m.safeFetch).not.toHaveBeenCalled()
  })
})
