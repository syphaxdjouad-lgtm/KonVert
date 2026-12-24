// @vitest-environment jsdom
//
// Ouvrir, enregistrer ou publier ne remplace jamais le HTML d'une page par un
// HTML recalculé qui perdrait son contenu, ni par du vide. Une forme de page
// par cas : tout ce que le code a pu écrire en base.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import React from 'react'
import EditorRoot from '../EditorRoot'
import { renderPageForExport } from '@/lib/pages/export-page'
import { renderPageV3 } from '@/lib/sections-v3/render-page'
import { renderTemplate } from '@/lib/templates'
import type { V3PageData } from '@/types/v3'

type Props = React.ComponentProps<typeof EditorRoot>
type OnSave = NonNullable<Props['onSave']>
type Json = Props['jsonContent']

const BUY = 'https://shop.example.com/p'
const legacy = {
  headline: 'Dormez mieux', subtitle: 'Douce', benefits: ['A'], faq: [], cta: 'Acheter', urgency: '',
  product_name: 'Lampe', price: '29.9', buy_url: BUY, _template_slug: 'etec-blue',
}
const v3: V3PageData & { _template_slug: string } = {
  styleId: 'soft', tone: 'friendly', language: 'fr', buy_url: BUY, _template_slug: 'soft',
  product: { title: 'Lampe', description: 'd', price: '29.99' }, images: ['https://cdn.shopify.com/a.jpg'],
  copy: { hero: { tagline: 'Respirez', subtagline: '' }, why_we_love: 'Avant' },
}
const editorState = { sectionOrder: [{ id: 'hero', key: 'hero', visible: true }], visualSettings: {}, globalStyles: {} }
const body = '<h1>RETOUCHE CLIENT</h1><p>29,90 €</p><button>Commander maintenant</button>'
const grapes = (inner = body) => `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>.a{}</style></head><body>${inner}</body></html>`
const plain = `<!DOCTYPE html><html><head></head><body>${body}</body></html>`
const taggedInGrapes = grapes(`<section data-section-id="hero">${body}</section>`)
const { benefits: _b, ...noBenefits } = legacy

const FROZEN: [string, unknown, string][] = [
  ['gabarit retouché dans l’ancien éditeur', legacy, grapes()],
  ['V3 retouchée dans l’ancien éditeur', v3, taggedInGrapes],
  ['V3 retouchée, avec un état d’éditeur', { ...v3, _editor_state: editorState }, taggedInGrapes],
  ['V3 d’avant les balises de section', v3, plain],
  ['page sans données', undefined, plain],
  ['page sans données, retouchée', undefined, grapes()],
  ['données sans gabarit connu', { ...legacy, _template_slug: undefined }, plain],
  ['données incomplètes : le rendu échoue', noBenefits, plain],
  ['données réduites au gabarit', { _template_slug: 'etec-solo' }, plain],
]

function open(json: unknown, staticHtml: string, props: Partial<Props> = {}) {
  const onSave = vi.fn<OnSave>().mockResolvedValue(undefined)
  const onPublish = vi.fn().mockResolvedValue(undefined)
  const el = (title: string) => (
    <EditorRoot jsonContent={json as Json} staticHtml={staticHtml} defaultTemplateId="etec-solo" onSave={onSave} onPublish={onPublish}
      stores={[{ id: 's1', name: 'Ma boutique', platform: 'shopify' }]} title={title} onTitleChange={() => {}} {...props} />
  )
  const view = render(el('Lampe'))
  return { onSave, onPublish, rename: (title: string) => view.rerender(el(title)) }
}

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

vi.setConfig({ testTimeout: 60_000 })
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

describe.each(FROZEN)('%s', (_name, json, html) => {
  it('ouvrir n’écrit rien ; titre et lien d’achat s’enregistrent sans toucher au HTML', async () => {
    const { onSave, rename } = open(json, html)
    await tick(6000)
    expect(onSave).not.toHaveBeenCalled()

    rename('Lampe 2')
    await tick(3100)
    expect(onSave.mock.calls.map(c => c[0])).toEqual([html])

    fireEvent.click(screen.getByRole('button', { name: 'Produit' }))
    expect(screen.queryByLabelText('Nom du produit')).toBeNull()
    fireEvent.change(screen.getByLabelText(/^Lien d’achat/), { target: { value: 'https://shop.example.com/new' } })
    await tick(3100)
    const [savedHtml, savedJson] = onSave.mock.calls.at(-1)!
    expect(savedHtml).toBe(html)
    expect(savedJson).toEqual({ ...(json as object | undefined), buy_url: 'https://shop.example.com/new' })

    // Relue et exportée : le contenu du client, avec ses boutons reliés.
    const out = renderPageForExport({ html_content: savedHtml, json_content: savedJson })
    expect(out.ok && out.html).toContain('RETOUCHE CLIENT')
    expect(out.ok && out.html).toContain('href="https://shop.example.com/new"')
  })

  it('le client est prévenu, et l’aperçu montre sa page', async () => {
    open(json, html)
    await tick(500)
    expect(screen.getByText(/titre, son lien et ses boutons d’achat/)).toBeTruthy()
    expect(screen.getByTitle('Preview').getAttribute('srcdoc')).toContain('RETOUCHE CLIENT')
  })

  it('Sauvegarder puis Publier gardent le HTML', async () => {
    const { onSave, onPublish } = open({ ...(json as object | undefined), buy_url: BUY }, html)
    await tick(0)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sauvegarder' })) })
    fireEvent.click(screen.getByRole('button', { name: 'Publier' }))
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: /Ma boutique/ })) })
    expect(onSave.mock.calls.map(c => c[0])).toEqual([html, html])
    expect(onPublish).toHaveBeenCalledTimes(1)
  })
})

describe('pages modifiables', () => {
  it.each([
    ['gabarit', legacy, renderTemplate('etec-blue', legacy)],
    ['V3 avec ses balises', v3, renderPageV3('soft', v3)],
    ['V3 avec un état d’éditeur', { ...v3, _editor_state: editorState }, renderPageV3('soft', v3)],
  ])('%s : tous les champs restent proposés', async (_n, json, html) => {
    open(json, html)
    await tick(500)
    expect(screen.queryByText(/titre, son lien et ses boutons d’achat/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Produit' }))
    expect(screen.getByLabelText('Nom du produit')).toBeTruthy()
  })
})

it('rendu impossible et aucun HTML stocké : échec annoncé, jamais de page vide écrite', async () => {
  const { onSave, rename } = open(noBenefits, '')
  await tick(0)
  rename('Autre')
  await tick(6000)
  expect(onSave).not.toHaveBeenCalled()
  expect(screen.getAllByRole('alert').map(a => a.textContent).join(' ')).toMatch(/pas enregistrées/)
})
