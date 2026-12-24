// @vitest-environment jsdom
//
// G-02 à G-08, G-26, G-27 : ce que le client voit et peut faire dans l'éditeur
// plein écran, et où partent ses modifications.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react'
import React from 'react'
import EditorRoot from '../EditorRoot'
import { PRODUCT_PANEL_ID, useEditorStore } from '../store'
import type { LandingPageData } from '@/types'

type Json = LandingPageData & { _template_slug?: string }

const page = (over: Partial<Json> = {}): Json => ({
  headline: 'Dormez mieux', subtitle: 'Une lumière douce', benefits: ['A'], faq: [], cta: 'Acheter', urgency: '',
  product_name: 'Lampe', price: '29.9', buy_url: 'https://shop.example.com/products/lampe',
  final_pitch: 'Le moment est venu.', story: { problem: 'P', agitation: 'A', solution: 'S', transformation: 'T' },
  _template_slug: 'etec-blue', ...over,
})

const stores = [{ id: 's1', name: 'Ma boutique', platform: 'shopify' as const }]
type OnSave = NonNullable<React.ComponentProps<typeof EditorRoot>['onSave']>

function open(props: Partial<React.ComponentProps<typeof EditorRoot>> = {}, json = page()) {
  const onSave = vi.fn<OnSave>().mockResolvedValue(undefined)
  const onPublish = vi.fn().mockResolvedValue(undefined)
  const view = render(
    <EditorRoot jsonContent={json} onSave={onSave} onPublish={onPublish} stores={stores} title="Lampe" onTitleChange={() => {}} {...props} />,
  )
  return { onSave, onPublish, ...view }
}

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const edit = (path: string, value: unknown) => act(async () => { useEditorStore.getState().updateSectionField(PRODUCT_PANEL_ID, path, value) })
const savedJson = (fn: { mock: { calls: unknown[][] } }, i = 0) => fn.mock.calls[i]![1] as Json

async function publishTo(name: RegExp) {
  fireEvent.click(screen.getByRole('button', { name: 'Publier' }))
  await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name })) })
}

vi.setConfig({ testTimeout: 60_000 }) // rendu complet de la page à chaque test
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('Publier (G-02)', () => {
  it('enregistre la page puis la publie', async () => {
    const order: string[] = []
    const onSave = vi.fn<OnSave>(async (_h, _j, o) => { order.push(`save:${o?.redirect}`) })
    const onPublish = vi.fn(async (id: string) => { order.push(`publish:${id}`) })
    open({ onSave, onPublish })
    await tick(0)
    await edit('headline', 'Nouveau')
    await publishTo(/Ma boutique/)
    expect(order).toEqual(['save:false', 'publish:s1'])
    expect(savedJson(onSave).headline).toBe('Nouveau')
  })

  it('second clic pendant l’enregistrement : une seule sauvegarde, une seule publication', async () => {
    let saved!: () => void
    const onSave = vi.fn<OnSave>(() => new Promise<void>(resolve => { saved = resolve }))
    let published!: () => void
    const onPublish = vi.fn(() => new Promise<void>(resolve => { published = resolve }))
    open({ onSave, onPublish })
    await tick(0)
    await publishTo(/Ma boutique/)
    const button = screen.getByRole('button', { name: /^Publi/ })
    expect(button.hasAttribute('disabled')).toBe(true)
    // Même un clic déjà parti (menu encore affiché) ne publie pas deux fois.
    fireEvent.click(button)
    const again = screen.queryByRole('menuitem', { name: /Ma boutique/ })
    if (again) await act(async () => { fireEvent.click(again) })
    await act(async () => { saved() })
    expect([onSave.mock.calls.length, onPublish.mock.calls.length]).toEqual([1, 1])
    await act(async () => { published() })
    // Terminé : une nouvelle publication reste possible.
    await publishTo(/Ma boutique/)
    expect(onSave).toHaveBeenCalledTimes(2)
  })

  it('double clic sur la même boutique : une seule publication', async () => {
    const { onSave, onPublish } = open()
    await tick(0)
    fireEvent.click(screen.getByRole('button', { name: 'Publier' }))
    const item = screen.getByRole('menuitem', { name: /Ma boutique/ })
    await act(async () => { item.click(); item.click() })
    expect([onSave.mock.calls.length, onPublish.mock.calls.length]).toEqual([1, 1])
  })

  it('page générée jamais enregistrée : Retour demande confirmation', async () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { onSave } = open({ unsaved: true, onSave: vi.fn<OnSave>().mockRejectedValue(new Error('réseau')) })
    await tick(0)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retour' })) })
    void onSave
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(back).not.toHaveBeenCalled()
  })

  it('enregistrement échoué : rien n’est publié, l’erreur est affichée', async () => {
    const { onPublish } = open({ onSave: vi.fn<OnSave>().mockRejectedValue(new Error('réseau')) })
    await tick(0)
    await publishTo(/Ma boutique/)
    expect(onPublish).not.toHaveBeenCalled()
    expect(screen.getAllByRole('alert').map(a => a.textContent).join(' ')).toMatch(/pas enregistrées/)
  })

  it('sans lien d’achat : message, et « Compléter » mène au champ', async () => {
    const { onPublish, onSave } = open({}, page({ buy_url: undefined }))
    await tick(0)
    await publishTo(/Ma boutique/)
    expect(onPublish).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Compléter' }))
    const input = screen.getByLabelText(/^Lien d’achat/)
    expect(document.activeElement).toBe(input)
    fireEvent.change(input, { target: { value: 'http://shop.example.com/x' } })
    expect(input.getAttribute('aria-invalid')).toBe('true')
    fireEvent.change(input, { target: { value: 'https://shop.example.com/x' } })
    await publishTo(/Ma boutique/)
    expect(savedJson(onSave).buy_url).toBe('https://shop.example.com/x')
    expect(onPublish).toHaveBeenCalledWith('s1')
  })

  it('messages visibles dans l’éditeur : alerte, échec, succès (G-27)', () => {
    open({ warning: 'Scrape partiel', publishError: 'Boutique injoignable', publishSuccess: { name: 'Ma boutique', url: 'https://shop.example.com/p' } })
    expect(screen.getByText('Scrape partiel')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('Boutique injoignable')
    expect(screen.getByRole('link', { name: 'Voir la page publiée' }).getAttribute('href')).toBe('https://shop.example.com/p')
  })

  it('le titre se modifie et s’enregistre', async () => {
    const onTitleChange = vi.fn()
    const onSave = vi.fn<OnSave>().mockResolvedValue(undefined)
    const { rerender } = open({ onTitleChange, onSave })
    await tick(0)
    fireEvent.change(screen.getByLabelText('Titre de la page'), { target: { value: 'Lampe 2' } })
    expect(onTitleChange).toHaveBeenCalledWith('Lampe 2')
    rerender(<EditorRoot jsonContent={page()} onSave={onSave} onPublish={vi.fn()} stores={stores} title="Lampe 2" onTitleChange={onTitleChange} />)
    await tick(3100)
    expect(onSave).toHaveBeenCalledTimes(1)
  })
})

describe('panneau Produit (G-03)', () => {
  it('modifie prix, devise et textes ; prix lu en français', async () => {
    const { onSave } = open({ initialFocus: 'price' }, page({ price: '' }))
    await tick(0)
    const price = screen.getByLabelText(/^Prix/, { selector: '[placeholder="29,90"]' })
    expect(document.activeElement).toBe(price)
    fireEvent.change(price, { target: { value: 'abc' } })
    expect(price.getAttribute('aria-invalid')).toBe('true')
    fireEvent.change(price, { target: { value: '1 299,90' } })
    fireEvent.change(screen.getByLabelText(/^Devise/), { target: { value: 'USD' } })
    fireEvent.change(screen.getByLabelText('Texte du bouton d’achat'), { target: { value: 'J’achète <b>' } })
    await tick(3100)
    expect(savedJson(onSave)).toMatchObject({ price: '1299.9', currency: 'USD', cta: 'J’achète &lt;b&gt;' })
    expect(onSave.mock.calls[0]![0]).toMatch(/1[\s\u202f]299,90[\s\u00a0]\$/)
  })
})

describe('devise tapée avec le prix', () => {
  const field = () => screen.getByLabelText(/^Prix/, { selector: '[placeholder="29,90"]' }) as HTMLInputElement
  const last = (fn: { mock: { calls: unknown[][] } }) => savedJson(fn, fn.mock.calls.length - 1)

  it.each(['12 000 DA', '49 $', 'Rs. 1,299.00'])('« %s » sur une page en euros : signalé, jamais enregistré en euros', async (typed) => {
    const { onSave } = open({ initialFocus: 'price' })
    await tick(0)
    fireEvent.change(field(), { target: { value: typed } })
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText(/autre devise/)).toBeTruthy()
    await tick(3100)
    expect(last(onSave).price).toBe('')
  })

  it('devise corrigée ensuite : le montant tapé est repris', async () => {
    const { onSave } = open({ initialFocus: 'price' })
    await tick(0)
    fireEvent.change(field(), { target: { value: '12 000 DA' } })
    fireEvent.change(screen.getByLabelText(/^Devise/), { target: { value: 'DZD' } })
    expect(field().value).toBe('12 000 DA')
    expect(field().getAttribute('aria-invalid')).toBe('false')
    await tick(3100)
    expect(last(onSave)).toMatchObject({ price: '12000', currency: 'DZD' })
  })

  it('« 3 x 29,90 € » n’est pas un prix', async () => {
    open({ initialFocus: 'price' })
    await tick(0)
    fireEvent.change(field(), { target: { value: '3 x 29,90 €' } })
    expect(field().getAttribute('aria-invalid')).toBe('true')
  })
})

describe('enregistrement (G-04, G-05, G-07, G-26)', () => {
  it('final_pitch modifié : enregistré avec le reste, sans exception', async () => {
    const { onSave } = open()
    await tick(0)
    await edit('story.problem', 'Nouveau problème')
    await edit('final_pitch.title', 'x') // ancienne clé, encore possible en mémoire
    await edit('final_pitch', 'À vous de jouer.')
    await tick(3100)
    expect(savedJson(onSave)).toMatchObject({ final_pitch: 'À vous de jouer.', story: { problem: 'Nouveau problème', agitation: 'A' } })
  })

  it('« réessayer » relance le vrai enregistrement', async () => {
    const onSave = vi.fn<OnSave>().mockRejectedValue(new Error('réseau'))
    open({ onSave })
    await tick(0)
    await edit('headline', 'Nouveau')
    await tick(5100)
    expect(onSave).toHaveBeenCalledTimes(2)
    expect(useEditorStore.getState().saveStatus).toBe('error')
    onSave.mockResolvedValue(undefined)
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'réessayer' })[0]!) })
    expect(onSave).toHaveBeenCalledTimes(3)
    expect(savedJson(onSave, 2).headline).toBe('Nouveau')
    expect(useEditorStore.getState().saveStatus).toBe('saved')
  })

  it('A modifiée puis B ouverte : A écrit A, B n’est pas touchée', async () => {
    const a = open({}, page({ product_name: 'Produit A' }))
    await tick(0)
    await edit('headline', 'A modifiée')
    a.unmount()
    const b = open({}, page({ product_name: 'Produit B' }))
    await tick(6000)
    expect(a.onSave).toHaveBeenCalledTimes(1)
    expect(savedJson(a.onSave)).toMatchObject({ product_name: 'Produit A', headline: 'A modifiée' })
    expect(b.onSave).not.toHaveBeenCalled()
    expect(useEditorStore.getState().saveStatus).toBe('idle')
  })

  it('Sauvegarder annule l’auto-save en attente', async () => {
    const { onSave } = open()
    await tick(0)
    await edit('headline', 'Nouveau')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sauvegarder' })) })
    await tick(6000)
    expect(onSave.mock.calls.map(c => c[2])).toEqual([{ redirect: true }])
  })

  it('données d’origine jamais modifiées sur place', async () => {
    const json = page()
    const { onSave } = open({}, json)
    await tick(0)
    await edit('story.problem', 'Autre')
    await tick(3100)
    expect(onSave).toHaveBeenCalled()
    expect(json.story!.problem).toBe('P')
  })

  it('fermeture : avertit et enregistre tout de suite, seulement s’il reste des modifications', async () => {
    const { onSave } = open()
    await tick(0)
    const close = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented }
    expect(close()).toBe(false)
    await edit('headline', 'Nouveau')
    let warned = false
    await act(async () => { warned = close() })
    expect(warned).toBe(true)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(close()).toBe(false)
  })
})

describe('pages V3 (G-16)', () => {
  const v3 = {
    styleId: 'soft', tone: 'friendly', language: 'fr', buy_url: 'https://shop.example.com/p', _template_slug: 'soft',
    product: { title: 'L&#39;Heure', description: 'd', price: '29.99' }, images: ['https://cdn.shopify.com/a.jpg'],
    copy: { hero: { tagline: 'Respirez', subtagline: '' }, why_we_love: 'Avant' },
  } as unknown as Json
  const tagged = '<html><body><section data-section-id="hero">x</section><section data-section-id="why_we_love">Avant</section></body></html>'

  it('une modification de section est enregistrée dans les données et dans le HTML', async () => {
    const { onSave } = open({ staticHtml: tagged }, v3)
    await tick(0)
    await act(async () => { useEditorStore.getState().openSubPanelEdit('why_we_love') })
    fireEvent.change(screen.getByLabelText('Texte'), { target: { value: 'Après l’été' } })
    await tick(3100)
    expect(savedJson(onSave)).toMatchObject({ copy: { why_we_love: 'Après l’été' } })
    expect(onSave.mock.calls[0]![0]).toContain('Après l’été')
    expect(onSave.mock.calls[0]![0]).not.toContain('Avant')
  })

  it('page trop ancienne : HTML gardé, seul le lien d’achat est proposé', async () => {
    const { onSave } = open({ staticHtml: '<html><body><section>Origine</section></body></html>' }, v3)
    await tick(0)
    fireEvent.click(screen.getByRole('button', { name: 'Produit' }))
    expect(screen.getAllByText(/ancienne version/).length).toBeGreaterThan(0)
    expect(screen.queryByLabelText('Nom du produit')).toBeNull()
    fireEvent.change(screen.getByLabelText(/^Lien d’achat/), { target: { value: 'https://shop.example.com/new' } })
    await tick(3100)
    expect(onSave.mock.calls[0]![0]).toContain('<section>Origine</section>')
    expect(savedJson(onSave).buy_url).toBe('https://shop.example.com/new')
  })
})
