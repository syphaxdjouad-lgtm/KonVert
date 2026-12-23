// Pages retouchées dans l'ancien éditeur : leurs boutons d'achat sont reconnus au
// libellé, signalés s'il y a un doute, ou choisis par le client. Sans DOM.
import { describe, it, expect } from 'vitest'
import { TEMPLATES } from '@/lib/templates'
import { mockLandingDataFull } from '@/lib/templates/__fixtures__/mock-landing-data-full'
import { decodeHtmlEntities } from '@/lib/utils/html'
import { listButtons } from '../buy-link'
import { renderPageForExport } from '../export-page'
import { renderStoredPage } from '../render-stored-page'

const BUY_URL = 'https://ma-boutique.fr/p'
const CTA = 'Je craque maintenant'
const base = { ...mockLandingDataFull, buy_url: undefined as string | undefined, language: 'fr', cta: CTA, price: '149', original_price: '199' }
const page = (slug: string, extra: Record<string, unknown>) => ({ html_content: null, json_content: { ...base, _template_slug: slug, ...extra } })
const grapes = (body: string) => ({
  html_content: `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>a{}</style></head><body>${body}</body></html>`,
  json_content: { ...base, _template_slug: 'etec-blue' } as Record<string, unknown>,
})

function clickables(html: string) {
  const markup = html.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
  return [...markup.matchAll(/<(a|button)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/\1\s*>/gi)].map((m) => ({
    href: /\shref="([^"]*)"/.exec(m[2]!)?.[1] ?? null,
    cta: /\sdata-cta/.test(m[2]!),
    text: decodeHtmlEntities(m[3]!.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(),
  }))
}

const linked = (body: string, json: Record<string, unknown> = {}) => {
  const p = grapes(body)
  Object.assign(p.json_content, { buy_url: BUY_URL }, json)
  const res = renderPageForExport(p)
  return res.ok ? clickables(res.html).map((el) => el.href).filter(Boolean) : res.code
}

describe('boutons d’achat d’une page retouchée', () => {
  it.each(['Je veux ma lampe', 'Acheter now', 'Acheter', 'Buy Now', 'Add to Cart — 29,90 €', 'Get the Duo'])(
    'un bouton déjà reconnu n’empêche pas de relier « %s »',
    (label) => expect(linked(`<button>${label}</button><button>${CTA}</button>`)).toEqual([BUY_URL, BUY_URL]),
  )

  it.each([
    'Réserver le mien', 'Je l’adopte', 'Mettre dans mon panier', 'En profiter', 'Voir l’offre', '29,90 € — Commander', 'Checkout',
    'اضغط هنا للطلب', 'للطلب اضغط', 'شراء', 'Hemen satın al', 'Sipariş ver', 'Sepete ekle', 'Купить', 'В корзину', 'Zamów teraz', 'Köp nu', 'カートに入れる', '구매하기',
    'Commandez-le', 'J’en profite', 'Reserve yours', 'Yes, I want it', 'In den Warenkorb', 'In winkelwagen',
  ])('libellé d’achat reconnu : %s', (label) => expect(linked(`<button>${label}</button>`)).toEqual([BUY_URL]))

  it.each(['Je veux en savoir plus', 'Order tracking', 'Commander des échantillons : guide', 'Voir l’offre de livraison', 'Suivre ma commande', 'Obtenir le guide'])(
    'jamais relié à l’achat : %s',
    (label) => expect(linked(`<button>${CTA}</button><button>${label}</button>`)).toEqual([BUY_URL]),
  )

  const unsure = (body: string, json: Record<string, unknown> = {}) => {
    const p = grapes(body)
    Object.assign(p.json_content, { buy_url: BUY_URL }, json)
    const res = renderPageForExport(p)
    return res.ok ? res.unsure : res.code
  }

  it('bouton probable mais pas certain : signalé avant l’export, avec son texte', () => {
    expect(unsure(`<button>${CTA}</button><button>Ma lampe à 29,90 €</button><a href="#prix">Je veux ma lampe</a><button>Menu</button>`))
      .toEqual(['Ma lampe à 29,90 €', 'Je veux ma lampe'])
    expect(unsure(`<button>${CTA}</button><button>Menu</button>`)).toEqual([])
  })

  it('le choix du client l’emporte, dans les deux sens', () => {
    const body = `<button>${CTA}</button><button>Ma lampe à 29,90 €</button><button>Go !</button>`
    const buy_buttons = { [CTA.toLowerCase()]: false, 'ma lampe à 29,90': true, go: true }
    expect(unsure(body, { buy_buttons })).toEqual([])
    expect(linked(body, { buy_buttons })).toEqual([BUY_URL, BUY_URL])
  })

  it('bouton choisi : ancre, formulaire, ou lien posé à la main (gardé)', () => {
    const buy_buttons = { go: true }
    expect(linked('<a href="#styles">Go</a>', { buy_buttons })).toEqual([BUY_URL])
    expect(linked('<form><button type="submit">Go</button></form>', { buy_buttons })).toEqual([BUY_URL])
    expect(linked('<a href="https://autre.fr/p">Go</a>', { buy_buttons, buy_url: '' })).toEqual(['https://autre.fr/p'])
  })

  it('liste des boutons et liens : textes uniques, choix actuel coché', () => {
    const list = listButtons(`<a href="#avis">Avis</a><button>${CTA} →</button><button>${CTA}</button><button data-cta>Fixe</button><button aria-label="Panier"><svg></svg></button><button></button>`, CTA)
    expect(list).toEqual([
      { key: 'avis', label: 'Avis', buy: false, locked: false, visible: true },
      { key: CTA.toLowerCase(), label: `${CTA} →`, buy: true, locked: false, visible: true },
      { key: 'fixe', label: 'Fixe', buy: true, locked: true, visible: true },
      { key: 'panier', label: 'Panier', buy: false, locked: false, visible: true },
    ])
  })

  it.each(TEMPLATES.map((t) => t.id))('%s retouché, bouton renommé : tous les achats reliés ou signalés', (slug) => {
    const RENAMED = 'Je veux ma lampe'
    const fresh = renderStoredPage(page(slug, { cta: RENAMED }))
    const old = `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>a{}</style></head><body>${fresh.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/ data-cta(?:="[a-z]*")?/g, '')}</body></html>`
    const res = renderPageForExport({ html_content: old, json_content: { ...base, _template_slug: slug, buy_url: BUY_URL } })
    if (!res.ok) throw new Error(res.message)
    const all = clickables
    const after = all(res.html)
    const buys = all(fresh).map((el) => el.cta)
    expect(after).toHaveLength(buys.length)
    const lost = after.filter((el, i) => buys[i] && el.href !== BUY_URL && !res.unsure.includes(el.text))
    const wrong = after.filter((el, i) => !buys[i] && el.href === BUY_URL)
    expect(lost.map((el) => `${el.href} ${el.text}`)).toEqual([])
    expect(wrong.map((el) => `${el.href} ${el.text}`)).toEqual([])
    // Pas d'alerte sans raison sur une page ordinaire.
    const real = clickables(fresh).filter((el) => el.cta).map((el) => el.text)
    expect(res.unsure.filter((label) => !real.includes(label))).toEqual([])
  })
})
