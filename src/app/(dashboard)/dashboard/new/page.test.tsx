// @vitest-environment jsdom
//
// Écran réel (assistant, ancien et nouvel éditeur) : seuls la base, les routes
// et le moteur GrapesJS sont simulés.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'
import { generateInputSchema } from '@/app/api/generate/input'
import { renderPageForExport } from '@/lib/pages/export-page'
import { renderTemplate } from '@/lib/templates'

type Row = Record<string, unknown> & { updated_at: string; html_content: string | null; json_content: Record<string, unknown> | null }
type Call = [url: string, body: Record<string, unknown> & { product?: Record<string, unknown> }]

const h = vi.hoisted(() => ({
  query: '', row: null as unknown, writes: [] as Record<string, unknown>[], calls: [] as unknown[], scrapes: [] as unknown[], clock: 0, failGeneration: false, failSave: false,
}))
const row = () => h.row as Row
const calls = () => h.calls as Call[]

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), useSearchParams: () => new URLSearchParams(h.query) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('next/link', () => ({ default: (p: object) => React.createElement('a', p) }))
vi.mock('next/dynamic', () => ({
  default: (load: () => Promise<{ default: React.ComponentType }>) => {
    const Lazy = React.lazy(load)
    return function Dynamic(p: object) { return <React.Suspense fallback={null}><Lazy {...p} /></React.Suspense> }
  },
}))
vi.mock('@/lib/analytics', () => ({ track: new Proxy({}, { get: () => () => {} }) }))
vi.mock('@/components/builder/BuilderLoader', () => ({ default: () => <div>GRAPES</div> }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) },
    from: (table: string) => {
      if (table === 'stores') return { select: async () => ({ data: [{ id: 's1', name: 'Ma boutique', platform: 'shopify', store_url: 'x' }] }) }
      const read = async () => ({ data: structuredClone(h.row), error: null })
      const query: Record<string, unknown> = { single: read, maybeSingle: read }
      for (const key of ['select', 'eq', 'abortSignal']) query[key] = () => query
      query.update = (patch: Record<string, unknown>) => {
        const filters: [string, unknown][] = []
        const chain: Record<string, unknown> = {
          eq: (k: string, v: unknown) => { filters.push([k, v]); return chain },
          select: () => chain,
          abortSignal: async () => {
            if (h.failSave) return { data: null, error: { message: 'réseau coupé' } }
            if (!filters.every(([k, v]) => row()[k] === v)) return { data: [], error: null }
            h.writes.push(patch)
            Object.assign(row(), structuredClone(patch), { updated_at: `t${++h.clock}` })
            return { data: [{ id: 'p1', updated_at: row().updated_at }], error: null }
          },
        }
        return chain
      }
      return query
    },
  }),
}))

const BUY = 'https://shop.example.com/p'
const json = { ...mockLandingDataFull, language: 'ar', price: '29.9', buy_url: undefined, _template_slug: 'etec-solo' }
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  Object.assign(h, { query: 'page_id=p1', writes: [], calls: [], scrapes: [], clock: 0, failGeneration: false, failSave: false })
  h.row = { id: 'p1', title: 'A', product_url: null, html_content: renderTemplate('etec-solo', json as never), json_content: JSON.parse(JSON.stringify(json)), updated_at: 't0' }
  Element.prototype.scrollTo = (() => {}) as never
  Element.prototype.scrollIntoView = () => {}
  const stored = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => { stored.set(k, v) }, removeItem: (k: string) => { stored.delete(k) }, clear: () => stored.clear(),
  })
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    const body = JSON.parse(init.body)
    h.calls.push([url, body])
    if (url.endsWith('/push')) {
      const res = renderPageForExport(row())
      return res.ok ? reply({ success: true, data: { url: 'https://x.example' } }) : reply({ error: res.message, code: res.code }, 422)
    }
    if (url === '/api/scrape') return reply({ data: h.scrapes.shift() })
    if (url === '/api/generate') {
      return h.failGeneration
        ? reply({ error: 'En panne' }, 500)
        : reply({ success: true, page_id: 'p1', data: { ...mockLandingDataFull, price: body.product.price, currency: body.product.currency } })
    }
    return reply({})
  })
})
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals() })

async function open(newEditor: boolean) {
  vi.stubEnv('NEXT_PUBLIC_KONVERT_NEW_EDITOR', newEditor ? 'true' : undefined)
  vi.resetModules()
  const { default: Page } = await import('./page')
  render(<Page />)
}
const wait = (ms = 60) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const pushes = () => calls().filter(([url]) => url.endsWith('/push')).length

const LONG = 60_000
const loaded = { timeout: 30_000 }

describe('ancien éditeur : lien d’achat', () => {
  const field = () => screen.getByLabelText<HTMLInputElement>(/^Lien d.achat/)
  const publish = async () => {
    fireEvent.click(screen.getByText('Publier'))
    fireEvent.click(await screen.findByText('Ma boutique'))
    await wait(200)
  }
  beforeEach(async () => { await open(false); await screen.findByText('GRAPES', {}, loaded); await wait() }, LONG)

  it('téléphone : le champ du lien a sa propre ligne, il ne pousse pas Publier hors de l’écran', () => {
    const bar = field().closest('.flex-wrap')
    expect(bar?.contains(screen.getByText('Publier'))).toBe(true)
    expect([...field().classList]).toEqual(expect.arrayContaining(['order-last', 'w-full', 'sm:order-none', 'sm:w-56']))
  }, LONG)

  it('taper le lien puis Publier suffit, et le HTML n’est jamais réécrit', async () => {
    const before = structuredClone(row())
    fireEvent.change(field(), { target: { value: BUY } })
    await publish()
    expect(h.writes.map((w) => Object.keys(w))).toEqual([['json_content']])
    expect(row().html_content).toBe(before.html_content)
    expect(row().json_content).toEqual({ ...before.json_content, buy_url: BUY })
    expect(pushes()).toBe(1)
    expect(await screen.findByText(/Publié sur Ma boutique/)).toBeTruthy()
  }, LONG)

  it('le lien s’enregistre seul en quittant le champ', async () => {
    fireEvent.change(field(), { target: { value: BUY } })
    fireEvent.blur(field())
    await waitFor(() => expect(row().json_content?.buy_url).toBe(BUY))
    expect(h.writes.map((w) => Object.keys(w))).toEqual([['json_content']])
    await publish()
    expect(h.writes).toHaveLength(1)
  }, LONG)

  it('page sans données : le lien est gardé, le contenu aussi', async () => {
    Object.assign(row(), { json_content: null })
    const html = row().html_content
    fireEvent.change(field(), { target: { value: BUY } })
    fireEvent.blur(field())
    await waitFor(() => expect(row().json_content).toEqual({ buy_url: BUY }))
    expect(row().html_content).toBe(html)
  }, LONG)

  it('sans lien : le message nomme le champ affiché, pas un bouton absent', async () => {
    await publish()
    const message = (await screen.findByText(/Ajoute le lien d’achat/)).textContent
    expect(message).toMatch(/champ « Lien d’achat »/)
    expect(message).not.toMatch(/bouton Produit/)
    expect(h.writes).toEqual([])
  }, LONG)

  it('lien refusé : rien n’est publié', async () => {
    fireEvent.change(field(), { target: { value: 'http://shop.example.com/p' } })
    await publish()
    expect(pushes()).toBe(0)
    expect(screen.getByText(/https:\/\//)).toBeTruthy()
  }, LONG)
})

describe('nouvel éditeur : lien d’achat', () => {
  const publish = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Publier' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /Ma boutique/ }))
    await wait(500)
  }
  beforeEach(async () => { await open(true); await screen.findByTitle('Preview', {}, loaded); await wait() }, LONG)

  it('lien puis Publier : seul le lien est écrit', async () => {
    const before = structuredClone(row())
    fireEvent.click(screen.getByRole('button', { name: 'Produit' }))
    fireEvent.change(await screen.findByLabelText(/^Lien d’achat/), { target: { value: BUY } })
    await publish()
    await waitFor(() => expect(pushes()).toBe(1))
    expect(h.writes.map((w) => Object.keys(w))).toEqual([['json_content']])
    expect(row().html_content).toBe(before.html_content)
    expect(row().json_content).toEqual({ ...before.json_content, buy_url: BUY })
  }, LONG)

  it('page déjà prête : publier n’écrit rien', async () => {
    cleanup()
    row().json_content!.buy_url = BUY
    await open(true)
    await screen.findByTitle('Preview', {}, loaded)
    await wait()
    await publish()
    await waitFor(() => expect(pushes()).toBe(1))
    expect(h.writes).toEqual([])
  }, LONG)

  it('texte changé dans un autre onglet : la publication s’arrête et le dit', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Produit' }))
    fireEvent.change(await screen.findByLabelText(/^Lien d’achat/), { target: { value: BUY } })
    Object.assign(row(), { title: 'Autre onglet', updated_at: 't-ailleurs' })
    await publish()
    expect(pushes()).toBe(0)
    expect(screen.getByText(/modifiée dans un autre onglet/)).toBeTruthy()
    expect(row()).toMatchObject({ title: 'Autre onglet', json_content: { buy_url: BUY } })
  }, LONG)

  it('visite ou publication entre-temps, contenu inchangé : publier marche', async () => {
    row().json_content!.buy_url = BUY
    cleanup()
    await open(true)
    await screen.findByTitle('Preview', {}, loaded)
    await wait()
    row().updated_at = 't-visite'
    await publish()
    await waitFor(() => expect(pushes()).toBe(1))
  }, LONG)

  it('ouvrir une page ne dit pas « Sauvegardé »', async () => {
    cleanup()
    vi.resetModules()
    const { default: Page } = await import('./page')
    render(<React.StrictMode><Page /></React.StrictMode>)
    await screen.findByTitle('Preview', {}, loaded)
    await wait(3600)
    expect(screen.queryAllByText(/Sauvegardé à/)).toEqual([])
    expect(h.writes).toEqual([])
  }, LONG)

  it('texte modifié : la page entière est enregistrée avant la publication', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Produit' }))
    fireEvent.change(await screen.findByLabelText(/^Lien d’achat/), { target: { value: BUY } })
    fireEvent.change(screen.getByLabelText(/^Titre principal/), { target: { value: 'Accroche neuve' } })
    await publish()
    await waitFor(() => expect(pushes()).toBe(1))
    expect(row().html_content).toContain('Accroche neuve')
    expect(row().json_content).toMatchObject({ headline: 'Accroche neuve', buy_url: BUY })
  }, LONG)

  it('sans lien : le message nomme le bouton Produit, qui existe', async () => {
    await publish()
    expect(await screen.findByText(/Ajoute le lien d’achat.*bouton Produit/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Produit' })).toBeTruthy()
    expect(pushes()).toBe(0)
  }, LONG)
})

// Page retouchée dans l'ancien éditeur : son HTML n'est plus recalculé.
describe.each([['ancien', false], ['nouvel', true]])('page retouchée, %s éditeur : choisir ses boutons d’achat', (_name, newEditor) => {
  const touched = (body: string) => {
    row().html_content = `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>a{}</style></head><body>${body}</body></html>`
    row().json_content!.buy_url = BUY
  }
  const start = async () => {
    await open(newEditor)
    await (newEditor ? screen.findByTitle('Preview', {}, loaded) : screen.findByText('GRAPES', {}, loaded))
    await wait()
  }
  const publish = async () => {
    fireEvent.click(newEditor ? screen.getByRole('button', { name: 'Publier' }) : screen.getByText('Publier'))
    fireEvent.click(newEditor ? await screen.findByRole('menuitem', { name: /Ma boutique/ }) : await screen.findByText('Ma boutique'))
    await wait(300)
  }

  it.each([
    ['aucun bouton reconnu', '<button>Vas-y</button><a href="#avis">Avis</a>', 'Vas-y', /Aucun bouton d’achat/],
    ['un bouton reconnu, un douteux', '<button>Commander</button><button>Ma lampe à 29,90 €</button>', 'Ma lampe à 29,90 €', /ressemblent.*Ma lampe à 29,90 €/],
  ])('%s : le client choisit, seul son choix est enregistré, puis la page part', async (_case, body, label, message) => {
    touched(`<p>29,90 €</p>${body}`)
    const before = structuredClone(row())
    await start()
    await publish()
    expect(pushes()).toBe(0)
    expect(screen.getByText(message)).toBeTruthy()
    if (newEditor) fireEvent.click(screen.getByRole('button', { name: 'Compléter' }))
    fireEvent.click(await screen.findByLabelText(new RegExp(label)))
    fireEvent.click(screen.getByText('Valider ces boutons'))
    await wait(200)
    if (newEditor) await publish()
    await waitFor(() => expect(pushes()).toBe(1))
    expect(h.writes.map((w) => Object.keys(w))).toEqual([['json_content']])
    expect(row().html_content).toBe(before.html_content)
    const sent = renderPageForExport(row())
    expect(sent.ok && sent.html.split(`href="${BUY}"`).length - 1).toBe(body.split('<button').length - 1)
  }, LONG)

  it('choix non enregistré : rien n’est publié, un nouveau clic réessaie', async () => {
    // Un bouton relié, un autre à choisir : la page partirait avec un bouton mort.
    touched('<p>29,90 €</p><button>Commander</button><button>Ma lampe à 29,90 €</button>')
    await start()
    await publish()
    if (newEditor) fireEvent.click(screen.getByRole('button', { name: 'Compléter' }))
    fireEvent.click(await screen.findByLabelText(/Ma lampe/))
    h.failSave = true
    const send = async () => {
      if (newEditor) await publish()
      else { fireEvent.click(screen.getByText('Valider ces boutons')); await wait(200) }
    }
    if (newEditor) { fireEvent.click(screen.getByText('Valider ces boutons')); await wait(100) }
    for (let i = 0; i < 2; i++) {
      await send()
      expect(pushes()).toBe(0)
      expect(screen.getAllByText(/réseau coupé/).length).toBeGreaterThan(0)
    }
    h.failSave = false
    await send()
    await waitFor(() => expect(pushes()).toBe(1))
    expect(row().json_content!.buy_buttons).toMatchObject({ 'ma lampe à 29,90': true })
  }, LONG)

  if (!newEditor) it('choix non enregistré puis abandonné : publier redemande', async () => {
    touched('<p>29,90 €</p><button>Commander</button><button>Ma lampe à 29,90 €</button>')
    await start()
    await publish()
    fireEvent.click(await screen.findByLabelText(/Ma lampe/))
    h.failSave = true
    fireEvent.click(screen.getByText('Valider ces boutons'))
    await wait(200)
    fireEvent.click(screen.getByText('Annuler'))
    h.failSave = false
    fireEvent.click(screen.getByText('Ma boutique'))
    await wait(300)
    expect(pushes()).toBe(0)
    expect(screen.getByText('Valider ces boutons')).toBeTruthy()
  }, LONG)

  if (newEditor) it('lien saisi dans un autre onglet : valider les boutons ici ne l’efface pas', async () => {
    touched('<p>29,90 €</p><button>Commander</button><button>Ma lampe à 29,90 €</button>')
    delete row().json_content!.buy_url
    h.query = 'page_id=p1&focus=buy_buttons'
    await start()
    Object.assign(row(), { json_content: { ...row().json_content, buy_url: BUY }, updated_at: 't-ailleurs' })
    fireEvent.click(await screen.findByLabelText(/Ma lampe/))
    fireEvent.click(screen.getByText('Valider ces boutons'))
    fireEvent.click(screen.getByRole('button', { name: /Sauvegarder/ }))
    await waitFor(() => expect(h.writes).toHaveLength(1))
    expect(row().json_content).toMatchObject({ buy_url: BUY, buy_buttons: { 'ma lampe à 29,90': true } })
  }, LONG)

  it('lien « vérifier les boutons » de Mes pages : la liste est ouverte', async () => {
    touched('<p>29,90 €</p><button>Vas-y</button>')
    h.query = 'page_id=p1&focus=buy_buttons'
    await start()
    expect(await screen.findByLabelText('Vas-y')).toBeTruthy()
  }, LONG)
})

describe.each([['ancien', false], ['nouvel', true]])('devise, %s éditeur', (_name, newEditor) => {
  const lamp = { title: 'Lampe de chevet', description: 'd', images: ['https://a.example/a.jpg'], price: '49', currency: 'USD', currency_uncertain: true }
  const vase = { ...lamp, title: 'Vase bleu', price: '29.9', currency: 'EUR', currency_uncertain: false }

  async function generate(url: string, answer?: string) {
    while (screen.queryByText('Précédent')) fireEvent.click(screen.getByText('Précédent'))
    fireEvent.change(screen.getByPlaceholderText(/aliexpress.com\/item/), { target: { value: url } })
    await launch(answer)
  }
  async function launch(answer?: string) {
    while (screen.queryByText('Suivant')) fireEvent.click(screen.getByText('Suivant'))
    fireEvent.click(screen.getByText(/Générer ma page/))
    await wait(150)
    if (answer) {
      fireEvent.change(await screen.findByLabelText('Devise'), { target: { value: answer } })
      fireEvent.click(screen.getByText('Continuer'))
      await wait(150)
    }
    expect(screen.queryByText('Continuer')).toBeNull() // aucune autre question
  }
  const sent = () => calls().filter(([url]) => url === '/api/generate').map(([, b]) => [b.product?.title ?? b.product?.product_name, b.product?.currency])

  beforeEach(async () => { h.query = ''; await open(newEditor); await wait() }, LONG)

  it('après un échec : la réponse ne passe pas au produit suivant', async () => {
    h.scrapes = [lamp, vase]
    h.failGeneration = true
    await generate('https://a.example/1', 'CAD')
    await screen.findByText('En panne')
    await generate('https://a.example/2')
    expect(sent()).toEqual([['Lampe de chevet', 'CAD'], ['Vase bleu', 'EUR']])
  }, LONG)

  it('nouvel essai du même produit : pas de seconde question', async () => {
    h.scrapes = [lamp, lamp]
    h.failGeneration = true
    await generate('https://a.example/1', 'CAD')
    await screen.findByText('En panne')
    await generate('https://a.example/1')
    expect(sent()).toEqual([['Lampe de chevet', 'CAD'], ['Lampe de chevet', 'CAD']])
  }, LONG)

  it('devise choisie à la main, page sûre d’une autre devise : la question est posée', async () => {
    h.scrapes = [vase]
    fireEvent.change(screen.getByDisplayValue(/Automatique/), { target: { value: 'CAD' } })
    await generate('https://a.example/2', 'EUR')
    expect(sent()).toEqual([['Vase bleu', 'EUR']])
  }, LONG)

  it('produit saisi à la main après un autre : la devise repart à zéro', async () => {
    h.scrapes = [lamp]
    h.failGeneration = true
    await generate('https://a.example/1', 'CAD')
    await screen.findByText('En panne')
    while (screen.queryByText('Précédent')) fireEvent.click(screen.getByText('Précédent'))
    fireEvent.click(screen.getByText(/Saisie manuelle/))
    fireEvent.change(screen.getByPlaceholderText(/Montre connectée/), { target: { value: 'Tapis berbère' } })
    fireEvent.change(screen.getByPlaceholderText('49,99€'), { target: { value: '29,90' } })
    await launch('EUR')
    expect(sent().at(-1)).toEqual(['Tapis berbère', 'EUR'])
  }, LONG)

  if (!newEditor) it('après un succès (bouton Retour) : la réponse ne passe pas au produit suivant', async () => {
    h.scrapes = [lamp, vase]
    await generate('https://a.example/1', 'CAD')
    await screen.findByText('GRAPES', {}, loaded)
    fireEvent.click(screen.getByText('Retour'))
    await generate('https://a.example/2')
    expect(sent()).toEqual([['Lampe de chevet', 'CAD'], ['Vase bleu', 'EUR']])
  }, LONG)
})

describe('assistant : tout ce que l’écran propose est accepté par le serveur', () => {
  const cards = () => [...document.querySelectorAll<HTMLButtonElement>('button.rounded-2xl.border-2')]
  // Lecture directe : les recherches par rôle ou par texte sont lentes sur un si grand écran.
  const button = (label: string) => [...document.querySelectorAll('button')].find(b => b.textContent!.trim().startsWith(label))
  const goTo = (label: 'Suivant' | 'Précédent', until = () => false) => {
    for (let i = 0; i < 8 && !until() && button(label); i++) fireEvent.click(button(label)!)
  }
  const inStep = (title: RegExp) => {
    const there = () => [...document.querySelectorAll('h1')].some(h => title.test(h.textContent!.trim()))
    goTo('Précédent')
    goTo('Suivant', there)
    expect(there()).toBe(true)
  }
  const styleStep = () => inStep(/^Style & Ton/)
  const tab = (name: 'Templates' | 'Styles V3') => fireEvent.click(button(name)!)
  /** Lance la génération et rend ce que le serveur en dirait. */
  async function send() {
    goTo('Suivant')
    const before = calls().length
    fireEvent.click(screen.getByText(/Générer ma page/))
    await waitFor(() => expect(calls().length).toBeGreaterThan(before))
    const body = calls().at(-1)![1] as { engine?: string; language?: string; page: { style: string } }
    await screen.findByText(/Générer ma page/)
    const res = generateInputSchema.safeParse(body)
    return { ok: res.success, v3: body.engine === 'v3', style: body.page.style, body }
  }
  const fill = async () => {
    await wait()
    fireEvent.click(screen.getByText(/Saisie manuelle/))
    fireEvent.change(screen.getByPlaceholderText(/Montre connectée/), { target: { value: 'Tapis berbère' } })
    fireEvent.change(screen.getByPlaceholderText('49,99€'), { target: { value: '29,90' } })
    fireEvent.change(screen.getByDisplayValue(/Automatique/), { target: { value: 'EUR' } })
  }
  const start = async (query = '') => { h.query = query; h.failGeneration = true; await open(false); await wait() }

  // Un test par carte : chacun prend aussi un ton, une plateforme et une langue
  // différents, si bien que toutes les options de l'écran sont passées.
  describe.each([['Templates', 11], ['Styles V3', 10]] as const)('%s', (name, count) => {
    const sentBefore = new Set<string>()
    const options = () => [...document.querySelectorAll<HTMLButtonElement>('button.rounded-xl.border-2')]
    const pick = (i: number) => {
      expect(options().length).toBeGreaterThan(1)
      expect(options().length).toBeLessThanOrEqual(count)
      fireEvent.click(options()[i % options().length]!)
    }

    it.each(Array.from({ length: count }, (_, i) => i))('carte %i', async (i) => {
      await start(); await fill()
      styleStep(); tab(name)
      expect(cards()).toHaveLength(count)
      fireEvent.click(cards()[i]!); pick(i)
      inStep(/^Plateforme cible$/); pick(i)
      inStep(/^Langue de la page$/); pick(i)
      const languages = options().length
      const sent = await send()
      expect(sent).toMatchObject({ ok: true, v3: name === 'Styles V3' })
      expect([...sentBefore]).not.toContain(sent.style)
      if (i < languages) expect([...sentBefore]).not.toContain(sent.body.language)
      sentBefore.add(sent.style).add(sent.body.language!)
    }, LONG)
  })

  it.each(['V', 'VT', 'Vv', 'VvT', 'VvTV', 'TtV', 'TtVT', 'TtVvT', 'VvTtV', 'VTV'])('onglets et choix dans l’ordre %s', async (path) => {
    await start(); await fill()
    const steps = { T: () => tab('Templates'), V: () => tab('Styles V3'), t: () => fireEvent.click(cards()[3]!), v: () => fireEvent.click(cards()[2]!) }
    styleStep()
    for (const key of path) steps[key as keyof typeof steps]()
    expect(await send()).toMatchObject({ ok: true, v3: path.replace(/[tv]/g, '').endsWith('V') })
  }, LONG)

  it('revenir sur un onglet retrouve son choix, la carte cochée est celle envoyée', async () => {
    await start(); await fill()
    styleStep(); tab('Templates'); fireEvent.click(cards()[3]!)
    const chosen = (await send()).style
    styleStep(); tab('Styles V3'); fireEvent.click(cards()[2]!); tab('Templates')
    expect((await send()).style).toBe(chosen)
  }, 2 * LONG)

  it('brouillon repris : style V3, ou modèle qui n’existe plus', async () => {
    for (const [selectedStyle, v3] of [['apple-clean', true], ['etec-disparu', false]] as const) {
      cleanup()
      localStorage.clear()
      await start(); await fill(); styleStep()
      const key = 'konvert-wizard-draft'
      const draft = JSON.parse(localStorage.getItem(key)!)
      cleanup()
      localStorage.setItem(key, JSON.stringify({ ...draft, data: { ...draft.data, selectedStyle } }))
      await start()
      expect(await send()).toMatchObject({ ok: true, v3 })
    }
  }, 2 * LONG)

  it('page V3 ouverte puis « Retour » : la nouvelle génération est acceptée', async () => {
    row().json_content = { ...row().json_content, _template_slug: 'soft', _engine: 'v3', product_name: 'Tapis', price: '29,90', currency: 'EUR' }
    await start('page_id=p1')
    await screen.findByText('GRAPES', {}, loaded)
    fireEvent.click(screen.getByText('Retour'))
    await fill()
    expect(await send()).toMatchObject({ ok: true, v3: true, style: 'soft' })
  }, 2 * LONG)

  it('page au modèle disparu puis « Retour » : l’assistant demande d’en choisir un', async () => {
    row().json_content = { ...row().json_content, _template_slug: 'etec-disparu' }
    await start('page_id=p1')
    await screen.findByText('GRAPES', {}, loaded)
    fireEvent.click(screen.getByText('Retour'))
    await fill()
    goTo('Suivant')
    fireEvent.click(screen.getByText(/Générer ma page/))
    await wait()
    expect(screen.getByText(/^Style & Ton/)).toBeTruthy()
    expect(screen.getByText(/Choisis un modèle/)).toBeTruthy()
    expect(calls()).toEqual([])
    fireEvent.click(cards()[1]!)
    expect(await send()).toMatchObject({ ok: true })
  }, 2 * LONG)
})
