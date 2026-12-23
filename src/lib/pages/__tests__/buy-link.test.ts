// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest'
import { TEMPLATES } from '@/lib/templates'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'
import { injectTracker } from '@/lib/analytics/tracker'
import { buyUrlError, normalizeBuyUrl, suggestBuyUrl, applyBuyLink, markBuyButtons } from '../buy-link'
import { renderPageForExport } from '../export-page'
import { renderStoredPage } from '../render-stored-page'

vi.setConfig({ testTimeout: 30_000 }) // full page parsed several times per test

const BUY_URL = 'https://ma-boutique.fr/cart/42:1?channel=page&ref=kvt'
const CTA = 'Je craque maintenant'
const base = { ...mockLandingDataFull, buy_url: undefined as string | undefined, language: 'fr', cta: CTA, price: '149', original_price: '199' }

function page(slug: string, extra: Record<string, unknown> = {}) {
  return { html_content: null, json_content: { ...base, _template_slug: slug, ...extra } }
}

function exportDoc(slug: string, extra: Record<string, unknown> = {}): Document {
  const res = renderPageForExport(page(slug, { buy_url: BUY_URL, ...extra }))
  if (!res.ok) throw new Error(res.message)
  return parse(res.html)
}

function parse(html: string): Document {
  // Seul le balisage est contrôlé. Feuilles, styles et images retirés : le DOM
  // de test irait les chercher sur le réseau (Google Fonts).
  const inert = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<(?:link|img|iframe|source)\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi, '')
  return new DOMParser().parseFromString(inert, 'text/html')
}

const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()

// Libellés d'achat des gabarits, écrits en dur ou traduits.
const BUY_WORDS = /^(?:\+ )?(acheter|commander|ajouter au panier|buy now|order now|add to cart|add to bag|add$|shop now|get the duo|offrir|découvrir maintenant)/i

describe('bouton d’achat : 43 gabarits', () => {
  it('couvre les 43 gabarits', () => expect(TEMPLATES).toHaveLength(43))

  it.each(TEMPLATES.map((t) => t.id))('%s : tous les boutons d’achat mènent au lien', (slug) => {
    const doc = exportDoc(slug)
    const clickables = [...doc.querySelectorAll('a,button,[role="button"]')]
    const buy = clickables.filter((el) => text(el).includes(CTA) || BUY_WORDS.test(text(el)))
    const dead = buy
      .filter((el) => el.tagName !== 'A' || el.getAttribute('href') !== BUY_URL || el.hasAttribute('onclick'))
      // Ancre du menu vers une section de la page : navigation, pas un achat.
      .filter((el) => !/^#[\w-]+$/.test(el.getAttribute('href') ?? '') || text(el).includes(CTA))
    expect(dead.map((el) => el.outerHTML.slice(0, 160))).toEqual([])
    // Au moins le bouton du haut, celui du bas et la barre mobile.
    expect(buy.length).toBeGreaterThanOrEqual(3)
    // Page posée dans une iframe par la boutique : le paiement s'ouvre en entier.
    expect(buy.filter((el) => el.getAttribute('href') === BUY_URL && el.getAttribute('target') !== '_top')).toEqual([])
    expect(doc.querySelector('#kvt-sticky-cta-btn')?.getAttribute('href')).toBe(BUY_URL)
    expect(buy.every((el) => el.hasAttribute('data-cta') || /^#/.test(el.getAttribute('href') ?? ''))).toBe(true)
  })

  it.each(TEMPLATES.map((t) => t.id))('%s : menus, ancres et autres liens inchangés', (slug) => {
    const others = (doc: Document) =>
      [...doc.querySelectorAll('a:not([data-cta]),button:not([data-cta])')].map((el) => `${el.getAttribute('href')}|${text(el)}`)
    const doc = exportDoc(slug)
    expect(others(doc)).toEqual(others(parse(renderStoredPage(page(slug)))))
    expect(others(doc).some((o) => o.startsWith(BUY_URL))).toBe(false)
  })
})

describe('export sans lien d’achat', () => {
  it.each(TEMPLATES.map((t) => t.id))('%s : bloqué avec un message qui nomme le champ', (slug) => {
    expect(renderPageForExport(page(slug))).toMatchObject({ ok: false, code: 'BUY_URL_MISSING' })
  })

  it.each(['http://ma-boutique.fr/p', 'javascript:alert(1)', 'https://localhost/x', 'https://u:p@ma-boutique.fr', '" onclick="x'])(
    'un lien refusé côté serveur bloque aussi : %s',
    (buy_url) => expect(renderPageForExport(page('etec-blue', { buy_url }))).toMatchObject({ code: 'BUY_URL_MISSING' }),
  )

  it('l’aperçu reste possible', () => {
    expect(renderStoredPage(page('etec-blue'))).toContain(CTA)
  })
})

describe('export sans prix', () => {
  it.each(TEMPLATES.map((t) => t.id))('%s : bloqué même si le gabarit masque le bloc prix', (slug) => {
    expect(renderPageForExport(page(slug, { price: '', buy_url: BUY_URL }))).toMatchObject({ code: 'PRICE_MISSING' })
  })
})

describe('pages de l’ancien éditeur (HTML non re-rendu)', () => {
  const grapes = (body: string) => ({
    html_content: `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>a{}</style></head><body>${body}</body></html>`,
    json_content: { ...base, _template_slug: 'etec-blue' } as Record<string, unknown>,
  })

  it('reconnaît les boutons d’achat à leur libellé', () => {
    const p = grapes(`<button class="b">${CTA} →</button><button>Add to Cart</button><a href="#avis">Avis</a>`)
    expect(renderPageForExport(p)).toMatchObject({ code: 'BUY_URL_MISSING' })
    p.json_content.buy_url = BUY_URL
    const res = renderPageForExport(p)
    const doc = parse(res.ok ? res.html : '')
    expect([...doc.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([BUY_URL, BUY_URL, '#avis'])
  })

  const linked = (body: string, json: Record<string, unknown> = {}) => {
    const p = grapes(body)
    Object.assign(p.json_content, { buy_url: BUY_URL }, json)
    const res = renderPageForExport(p)
    return res.ok ? [...parse(res.html).querySelectorAll('a')].map((a) => a.getAttribute('href')) : res.code
  }

  it.each(['Je veux mon sérum', 'Acheter', 'Commander', 'J’en profite', 'Shop now', 'Get yours', 'Lo quiero', 'Jetzt kaufen', 'اطلب الآن'])(
    'bouton renommé par le client : %s',
    (label) => expect(linked(`<a href="#avis">Avis</a><button type="button">${label} →</button>`)).toEqual(['#avis', BUY_URL]),
  )

  it('aucun bouton d’achat reconnu : bloqué, pas exporté sans moyen d’acheter', () => {
    expect(linked('<button>En savoir plus</button><a href="#avis">Commander des avis</a><form><button type="submit">Obtenir le guide</button></form>')).toBe('BUY_BUTTON_CHOICE')
  })

  it('respecte un bouton déjà relié à la main', () => {
    const p = grapes(`<a href="https://autre.fr/p">${CTA}</a>`)
    const res = renderPageForExport(p)
    expect(res.ok && res.html).toContain('href="https://autre.fr/p" target="_top"')
  })

  it('un onglet choisi par le client reste son choix', () => {
    const res = renderPageForExport(grapes(`<a href="https://autre.fr/p" target="_blank">${CTA}</a>`))
    expect(res.ok && res.html).toContain('href="https://autre.fr/p" target="_blank"')
  })
})

describe('applyBuyLink', () => {
  it('échappe l’URL et garde style, classe et survol', () => {
    const out = applyBuyLink(
      `<button data-cta class="x" onclick="go(a>b)" onmouseover="this.style.opacity='.8'" style="flex:1">Go</button>`,
      'https://b.fr/?a=1&b=2',
    )
    expect(out).toContain(
      `<a data-cta="button" href="https://b.fr/?a=1&amp;b=2" target="_top" class="x" onmouseover="this.style.opacity='.8'" style="flex:1">Go</a>`,
    )
  })

  it('est idempotente et suit un changement de lien', () => {
    const once = applyBuyLink('<button data-cta>Go</button>', 'https://a.fr/')
    expect(applyBuyLink(once, 'https://a.fr/')).toBe(once)
    expect(applyBuyLink(once, 'https://b.fr/')).toBe(once.replace('https://a.fr/', 'https://b.fr/'))
  })

  it('ne touche ni les scripts ni un bouton non marqué', () => {
    const html = `<script>var s='<button data-cta>x</button>'</script><button>Menu</button>`
    expect(applyBuyLink(html, BUY_URL)).toBe(html)
    expect(markBuyButtons('<a href="#story">Notre histoire</a>', CTA)).toBe('<a href="#story">Notre histoire</a>')
  })
})

describe('normalizeBuyUrl / suggestBuyUrl', () => {
  it('https seulement', () => {
    expect(normalizeBuyUrl(' https://shop.fr/p ')).toBe('https://shop.fr/p')
    for (const bad of ['', null, 12, 'shop.fr/p', 'http://shop.fr', 'data:text/html,x', 'https://shop.fr/a b', `https://a.fr/${'x'.repeat(2050)}`]) {
      expect(normalizeBuyUrl(bad)).toBeNull()
    }
  })

  it('apostrophe acceptée, encodée', () => {
    expect(normalizeBuyUrl("https://shop.fr/p/l'heure?a='b'")).toBe('https://shop.fr/p/l%27heure?a=%27b%27')
    expect(buyUrlError("https://shop.fr/p/l'heure")).toBeNull()
  })

  it('le message donne la vraie cause', () => {
    expect(buyUrlError('http://shop.fr/p')).toMatch(/commencer par https/)
    expect(buyUrlError('shop.fr/p')).toMatch(/commencer par https/)
    for (const bad of ['https://shop.fr/a b', 'https://shop.fr/"x"', 'https://localhost/x']) {
      expect(buyUrlError(bad)).not.toMatch(/commencer par https/)
    }
  })

  it('ne propose que la boutique du client', () => {
    const stores = ['https://www.ma-boutique.fr', 'demo.myshopify.com']
    expect(suggestBuyUrl('https://ma-boutique.fr/products/a', stores)).toBe('https://ma-boutique.fr/products/a')
    expect(suggestBuyUrl('https://demo.myshopify.com/products/a', stores)).toBe('https://demo.myshopify.com/products/a')
    expect(suggestBuyUrl('https://fr.aliexpress.com/item/1.html', stores)).toBeNull()
    expect(suggestBuyUrl('https://ma-boutique.fr.evil.com/p', stores)).toBeNull()
    expect(suggestBuyUrl('https://ma-boutique.fr/p', [])).toBeNull()
  })
})

describe('comptage des clics', () => {
  it('compte un bouton d’achat quel que soit son libellé, et lui seul', () => {
    const calls: string[] = []
    const w = window as unknown as { fetch: unknown }
    w.fetch = (_u: string, init: { body: string }) => { calls.push(JSON.parse(init.body).event_type); return Promise.resolve() }
    document.body.innerHTML = '<a id="menu" href="#commande">Commander, mode d’emploi</a><a id="buy" data-cta="link"><b>أضف إلى السلة</b></a>'
    const script = /<script>([\s\S]*)<\/script>/.exec(injectTracker('', 'p1', 'https://k.test'))![1]
    new Function(script)()
    document.getElementById('menu')!.click()
    expect(calls).toEqual(['view'])
    document.querySelector<HTMLElement>('#buy b')!.click()
    expect(calls).toEqual(['view', 'cta_click'])
  })
})

it('page dont le rendu est vide : jamais exportée', () => {
  const json = { styleId: 'soft', _template_slug: 'soft', images: [], product: { title: 'Lampe', price: '29.90' }, copy: {}, buy_url: BUY_URL }
  expect(renderPageForExport({ html_content: null, json_content: json })).toMatchObject({ ok: false })
})
