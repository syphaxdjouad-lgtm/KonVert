import { describe, it, expect } from 'vitest'
import {
  upgradeLegacyHtml,
  translateRawI18nKeys,
  addCurrencyToBarePrices,
  moveTrailingSectionsBeforeFooter,
  COMPAT_STYLE_ATTR,
  neutralizeInventedPolicies,
} from '../upgrade-legacy-html'
import { t } from '@/lib/i18n/ui-labels'

// Ancienne page reconstituée (état prod avant le 05/12) : appel trans() imprimé
// tel quel, clé brute en majuscules, image Unsplash, prix « 35 » sans devise,
// sections IA collées après le footer, texte modifié par le client.
const PRODUCT_IMG = 'https://cdn.shopify.com/s/files/tshirt-front.jpg'
const OLD_PAGE = `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><title>T-shirt</title></head>
<body>
<section class="hero"><h1>Mon t-shirt préféré, retouché par moi</h1>
  <img src="https://images.unsplash.com/photo-123?w=800" alt="">
  <span class="price-amount">35</span> <span class="reviews">35 avis</span>
  <div class="fpls-trust-item"><svg></svg> trans(lang, 'trust.freeShippingOffered')</div>
  <span class="fpls-marquee-item">BESPOKE.BADGE.RETURNS30</span>
</section>
<section class="testimonials"><blockquote>Top<footer>— Léa</footer></blockquote></section>
<footer class="site-footer">© Boutique</footer>
<section class="fts-wrap"><h2>Caractéristiques IA</h2></section>
<section class="faq-wrap"><h2>FAQ IA</h2><section class="inner">x</section></section>
<script>console.log(1)</script>
</body>
</html>`

const CTX = { lang: 'fr', images: [PRODUCT_IMG], price: '35', originalPrice: null }

describe('upgradeLegacyHtml — ancienne page', () => {
  const out = upgradeLegacyHtml(OLD_PAGE, CTX)

  it('traduit les appels trans() imprimés et les clés brutes', () => {
    expect(out).not.toContain('trans(lang')
    expect(out).toContain(t('fr', 'trust.freeShippingOffered'))
    expect(out).not.toMatch(/BESPOKE\.BADGE/i)
    expect(out).toContain(t('fr', 'bespoke.badge.returns30').toUpperCase())
  })

  it('remet le footer de page en dernier, sections dans leur ordre', () => {
    const footer = out.indexOf('<footer class="site-footer">')
    expect(out.indexOf('Caractéristiques IA')).toBeLessThan(footer)
    expect(out.indexOf('FAQ IA')).toBeLessThan(footer)
    expect(out.indexOf('Caractéristiques IA')).toBeLessThan(out.indexOf('FAQ IA'))
    expect(out.slice(footer)).not.toContain('<section')
    // Le <footer> de citation reste dans son témoignage.
    expect(out).toContain('<blockquote>Top<footer>— Léa</footer></blockquote>')
    // Le script reste en fin de body.
    expect(out.indexOf('<script>')).toBeGreaterThan(footer)
  })

  it("remplace l'image de banque d'images par l'image produit", () => {
    expect(out).not.toContain('unsplash')
    expect(out).toContain(PRODUCT_IMG)
  })

  it('ajoute la devise au prix nu, pas au compteur d’avis', () => {
    expect(out).toMatch(/<span class="price-amount">35,00\s€<\/span>/)
    expect(out).toContain('<span class="reviews">35 avis</span>')
  })

  it('garde le texte saisi par le client', () => {
    expect(out).toContain('<h1>Mon t-shirt préféré, retouché par moi</h1>')
  })

  it('ajoute le correctif anti-débordement mobile dans <head>', () => {
    const style = out.indexOf(COMPAT_STYLE_ATTR)
    expect(style).toBeGreaterThan(-1)
    expect(style).toBeLessThan(out.indexOf('</head>'))
    expect(out).toContain('overflow-x:clip')
    expect(out).toContain('contain:paint')
  })

  it('est idempotente (2 passes = 1 passe)', () => {
    expect(upgradeLegacyHtml(out, CTX)).toBe(out)
  })
})

describe('upgradeLegacyHtml — garde-fous', () => {
  it('ne change rien de visible sans motif connu (seul le CSS est ajouté)', () => {
    const html = '<html lang="en"><head></head><body><h1>Hello</h1><footer>f</footer></body></html>'
    const out = upgradeLegacyHtml(html, { lang: 'en' })
    expect(out.replace(/<style data-kvt-compat>[^<]*<\/style>/, '')).toBe(html)
  })

  it('laisse une clé inconnue et un prix différent intacts', () => {
    expect(translateRawI18nKeys("x trans(lang, 'nope.unknown') y", 'fr')).toBe("x trans(lang, 'nope.unknown') y")
    expect(addCurrencyToBarePrices('<span class="price">42</span>', 'fr', ['35'])).toBe('<span class="price">42</span>')
    expect(addCurrencyToBarePrices('<span class="price">35</span>', 'fr', [null])).toBe('<span class="price">35</span>')
  })

  it('traduit dans la langue de <html lang> à défaut de langue fournie', () => {
    const html = `<html lang="en"><body>trans(lang, 'hero.securePayment')</body></html>`
    expect(upgradeLegacyHtml(html)).toContain(t('en', 'hero.securePayment'))
  })

  it('sans footer de page (footer dans une section), ne déplace rien', () => {
    const html = '<section><blockquote>a<footer>b</footer></blockquote></section><section>c</section>'
    expect(moveTrailingSectionsBeforeFooter(html)).toBe(html)
  })

  it('sans image produit, garde les images existantes', () => {
    const html = '<img src="https://images.unsplash.com/p">'
    expect(upgradeLegacyHtml(html, { images: [] })).toContain('unsplash')
  })
})

describe('neutralizeInventedPolicies — libellés chiffrés des anciens gabarits', () => {
  it.each([
    ["<span>Dès 50€ d'achat</span>", 'fr', 'trust.fromAmount'],
    ['<span>Dès 50€ d&#39;achat</span>', 'fr', 'trust.fromAmount'],
    ['<p>From €49 purchase</p>', 'en', 'trust.fromAmount'],
    ['<span> Retour 30j </span>', 'fr', 'trust.returnDays'],
    ['<span>30-day return</span>', 'en', 'trust.returnDays'],
    ['<span>Express 24h</span>', 'fr', 'trust.expressHours'],
    ['<span>Garantie 5 ans</span>', 'fr', 'trust.warrantyYears'],
    ['<span>2-year warranty</span>', 'en', 'trust.warrantyYears'],
    ['<span>Garantie 30 jours</span>', 'fr', 'hero.guarantee30'],
    ['<span>Livraison rapide 48h</span>', 'fr', 'trust.fastShipping48h'],
  ])('%s → libellé sans chiffre', (html, lang, key) => {
    const out = neutralizeInventedPolicies(html)
    expect(out).toContain(t(lang, key))
    expect(out).not.toMatch(/\d/)
  })

  it('respecte la casse majuscule (bandeaux défilants)', () => {
    expect(neutralizeInventedPolicies('<span class="m">GARANTIE 2 ANS</span>')).toBe(
      `<span class="m">${t('fr', 'trust.warrantyYears').toUpperCase()}</span>`,
    )
  })

  it('ne touche pas un texte libre qui contient ces mots', () => {
    const html = "<p>Notre garantie 2 ans couvre tout, dès 50€ d'achat.</p><span>35 avis</span>"
    expect(neutralizeInventedPolicies(html)).toBe(html)
  })

  it('upgradeLegacyHtml applique la passe et reste idempotent', () => {
    const page = "<html lang=\"fr\"><head></head><body><span>Dès 50€ d'achat</span><span>Retour 30j</span></body></html>"
    const once = upgradeLegacyHtml(page)
    expect(once).not.toMatch(/50€|30j/)
    expect(upgradeLegacyHtml(once)).toBe(once)
  })
})
