// Une page retouchée a perdu ses scripts : sa barre d'achat collante ne s'affiche
// plus. Un bouton que personne ne voit ne prouve pas qu'on peut acheter.
import { describe, it, expect } from 'vitest'
import { listButtons } from '../buy-link'
import { renderPageForExport } from '../export-page'
import { readScreen } from '../page-screen'

const BUY_URL = 'https://ma-boutique.fr/p'
const STICKY_CSS = '#kvt-sticky-wrapper{position:fixed;bottom:0;transform:translateY(100%);opacity:0}#kvt-sticky-wrapper.kvt-visible{transform:none;opacity:1}'
const STICKY = '<div id="kvt-sticky-wrapper"><button id="kvt-sticky-cta-btn" type="button">Commander</button></div>'
const page = (body: string, json: Record<string, unknown> = {}, css = '') => ({
  html_content: `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>${STICKY_CSS}${css}</style></head><body>${body}</body></html>`,
  json_content: { product_name: 'Lampe', cta: 'Commander', price: '149', _template_slug: 'etec-blue', buy_url: BUY_URL, ...json },
})
const run = (...args: Parameters<typeof page>) => {
  const res = renderPageForExport(page(...args))
  return res.ok ? (res.html.match(/<a\b[^>]*href="https:\/\/ma-boutique\.fr\/p"/g) ?? []).length : res.code
}

describe('bouton d’achat que le visiteur voit', () => {
  it('barre collante seule reliée : la liste de choix s’ouvre', () => {
    expect(run(`<button>Lampe pour moi</button>${STICKY}`)).toBe('BUY_BUTTON_CHOICE')
  })

  it.each([
    ['display:none', '<button id="b">Commander</button>', '#b{display:none}'],
    ['parent caché', '<div class="off"><button>Commander</button></div>', '.off{visibility:hidden}'],
    ['style inline', '<button style="opacity:0">Commander</button>', ''],
    ['attribut hidden', '<section hidden><button>Commander</button></section>', ''],
    ['non cliquable', '<button class="x">Commander</button>', '.x{pointer-events:none}'],
    ['caché sur téléphone', '<button class="d">Commander</button>', '@media (max-width:640px){.d{display:none}}'],
    ['caché sur ordinateur', '<button class="m">Commander</button>', '@media (min-width:1024px){.m{display:none}}'],
  ])('caché (%s) : pas une preuve', (_, body, css) => {
    expect(run(`${body}<button>Lampe pour moi</button>`, {}, css)).toBe('BUY_BUTTON_CHOICE')
  })

  it.each([
    ['apparition animée', '<button class="f">Commander</button>', '.f{opacity:0;animation:up .6s forwards}'],
    ['état de survol', '<button class="h">Commander</button>', '.h:hover{opacity:0}'],
    ['règle annulée ensuite', '<button class="r">Commander</button>', '.r{display:none}.r{display:flex}'],
    ['un par écran', '<button class="d">Commander</button><button class="m">Commander</button>', '@media (max-width:640px){.d{display:none}}@media (min-width:641px){.m{display:none}}'],
  ])('visible (%s) : la page part', (_, body, css) => {
    expect(run(body, {}, css)).toBeGreaterThan(0)
  })

  it('un texte relié à un endroit vaut pour tous les boutons de même texte', () => {
    const buy_buttons = { 'lampe pour moi': true }
    expect(run(`<button>Lampe pour moi</button><a href="#prix">Lampe pour moi</a><form><button type="submit">Lampe pour moi →</button></form>${STICKY}`, { buy_buttons })).toBe(4)
    // Même texte que la barre collante, sur une ancre et un bouton d'envoi.
    expect(run(`<form><button type="submit">Je commande</button></form><button>Commander</button><button>Je commande</button>${STICKY}`)).toBe(4)
  })

  it('choix déjà validé, visible sur un seul écran : on ne redemande pas sans fin', () => {
    expect(run('<button class="d">Lampe</button><button>Menu</button>', { buy_buttons: { lampe: true, menu: false } }, '@media (max-width:640px){.d{display:none}}')).toBe(1)
  })

  it('choix qui ne porte que sur un bouton caché : la liste se rouvre', () => {
    expect(run(`<button>Lampe pour moi</button>${STICKY}`, { buy_buttons: { commander: true, 'lampe pour moi': false } })).toBe('BUY_BUTTON_CHOICE')
  })

  it('la liste dit quels textes ne sont pas à l’écran', () => {
    const { html_content } = page(`<button>Lampe pour moi</button>${STICKY}`)
    expect(listButtons(html_content, 'Commander')).toEqual([
      { key: 'lampe pour moi', label: 'Lampe pour moi', buy: false, locked: false, visible: true },
      { key: 'commander', label: 'Commander', buy: true, locked: false, visible: false },
    ])
  })

  it('bouton transparent : visible seulement si un script gardé peut le faire apparaître', () => {
    const html = '<style>.s{opacity:0}</style><button class="s">Commander</button>'
    const seen = (h: string) => [...readScreen(h).values()][0]!.visible
    expect(seen(html)).toEqual([false, false])
    expect(seen(`${html}<script>show()</script>`)).toEqual([true, true])
  })

  it('page de 400 Ko : lecture en moins de deux secondes', () => {
    const css = Array.from({ length: 1500 }, (_, i) => `.c${i} .d${i}{display:flex}`).join('')
    const html = `<style>${css}</style>${'<div class="c1"><p class="d1"><button>Go</button></p></div>'.repeat(4000)}`
    const start = performance.now()
    expect(readScreen(html).size).toBe(4000)
    expect(performance.now() - start).toBeLessThan(2000)
  })
})
