import { UI_LABELS, t } from '@/lib/i18n/ui-labels'
import { moveRichSectionsBeforeFooter, replaceStockImages } from '@/lib/templates/post-process'
import { resolveDisplayPrices, toAmount } from '@/lib/utils/price'

// Passe de mise à niveau du HTML DÉJÀ GÉNÉRÉ (pages enregistrées avant les
// correctifs du 05/12, ou retouchées dans l'ancien éditeur GrapesJS) :
// appliquée à l'affichage et à l'export, sans IA ni écriture en base.
// Règles : idempotente (2 passes = 1 passe), ne touche jamais un texte libre
// — seulement des motifs produits par les anciens gabarits (appel trans()
// imprimé tel quel, clé i18n brute, prix nu égal au prix stocké, image de
// banque d'images, sections IA collées sous le footer).

export interface LegacyHtmlContext {
  /** Langue de la page (json_content.language) ; à défaut, <html lang>. */
  lang?: string
  /** Images réelles du produit (json_content.images). */
  images?: readonly string[]
  /** Prix stockés sans devise (json_content.price / original_price). */
  price?: string | null
  originalPrice?: string | null
  /** Devise de la page (json_content.currency) ; absente = euros. */
  currency?: string | null
}

export const COMPAT_STYLE_ATTR = 'data-kvt-compat'

// Mobile : rien ne doit élargir la page (bandeaux défilants, grilles fixes).
// overflow-x:clip ne crée pas de conteneur de défilement (les en-têtes
// sticky restent fonctionnels) ; hidden sert de repli aux vieux navigateurs.
// :where() est tolérant : sans support de :has(), la règle ne matche rien.
const COMPAT_CSS =
  'body{overflow-x:hidden;overflow-x:clip}' +
  'img,video{max-width:100%}' +
  ':where(:has(> [class*="marquee-track"], > [class*="ticker-track"], > [class*="-trackb"], > [style*="animation:marquee"])){contain:paint;max-width:100%}'

export function injectCompatCss(html: string): string {
  if (html.includes(COMPAT_STYLE_ATTR)) return html
  const tag = `<style ${COMPAT_STYLE_ATTR}>${COMPAT_CSS}</style>`
  const head = html.search(/<\/head>/i)
  if (head !== -1) return html.slice(0, head) + tag + html.slice(head)
  return tag + html
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Langue déclarée sur <html lang="…">, sinon undefined. */
export function htmlLang(html: string): string | undefined {
  return /<html[^>]*\blang=["']?([a-zA-Z-]+)/i.exec(html)?.[1]?.slice(0, 2).toLowerCase()
}

const LABEL_KEYS_LOWER = new Map(Object.keys(UI_LABELS).map((k) => [k.toLowerCase(), k]))

/**
 * « trans(lang, 'trust.freeShippingOffered') » imprimé littéralement par un
 * ancien gabarit, ou clé brute seule dans un élément (t() renvoyait la clé) →
 * libellé du dictionnaire dans la langue de la page. Clé inconnue : inchangé.
 */
export function translateRawI18nKeys(html: string, lang: string | undefined): string {
  const withCalls = html.replace(
    /\b(?:trans|t)\(\s*lang\s*,\s*['"]([a-zA-Z0-9_.]+)['"]\s*\)(\.toUpperCase\(\))?/g,
    (match, key: string, upper: string | undefined) => {
      if (!(key in UI_LABELS)) return match
      const label = t(lang, key)
      return escapeHtml(upper ? label.toUpperCase() : label)
    },
  )
  // Clé brute seule dans un nœud texte (ex. « >BESPOKE.BADGE.RETURNS30< »).
  return withCalls.replace(/>(\s*)([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)(\s*)</g, (match, pre: string, raw: string, post: string) => {
    const key = LABEL_KEYS_LOWER.get(raw.toLowerCase())
    if (!key) return match
    const label = t(lang, key)
    const upper = raw === raw.toUpperCase() && raw !== raw.toLowerCase()
    return `>${pre}${escapeHtml(upper ? label.toUpperCase() : label)}${post}<`
  })
}

/**
 * Prix stocké sans devise (« 35 », « 20.90 ») affiché seul dans un élément de
 * prix (classe contenant « price » / « prix ») → prix formaté dans la devise et la
 * langue de la page. Seule une valeur exactement égale au prix ou au prix barré
 * stocké est concernée (un compteur « 35 avis » ne bouge pas) ; sans prix
 * stocké, rien ne change.
 */
export function addCurrencyToBarePrices(
  html: string,
  lang: string | undefined,
  prices: readonly (string | null | undefined)[],
  currency?: string | null,
): string {
  const known = new Set(prices.map((p) => toAmount(p, currency)).filter((n): n is number => n != null && n > 0))
  if (known.size === 0) return html
  const PRICE_NODE = /(<[a-z][a-z0-9]*\b[^>]*\bclass=["'][^"']*(?:price|prix)[^"']*["'][^>]*>)(\s*)(\d{1,6}(?:[.,]\d{1,2})?)(\s*)</gi
  return html.replace(PRICE_NODE, (match, tag: string, pre: string, raw: string, post: string) => {
    const amount = toAmount(raw, currency)
    if (amount == null || !known.has(amount)) return match
    const formatted = resolveDisplayPrices(amount, null, undefined, lang, currency).price
    return formatted ? `${tag}${pre}${formatted}${post}<` : match
  })
}

/** Index de la balise fermante correspondant à l'ouverture `<tag` en `start`. */
function matchingClose(html: string, start: number, tag: string): number {
  const re = new RegExp(`<${tag}\\b|</${tag}\\s*>`, 'gi')
  re.lastIndex = start
  let depth = 0
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[0][1] === '/' ? -1 : 1
    if (depth === 0) return m.index + m[0].length
  }
  return -1
}

function sectionDepthAt(html: string, index: number): number {
  const before = html.slice(0, index)
  return (before.match(/<section\b/gi)?.length ?? 0) - (before.match(/<\/section\s*>/gi)?.length ?? 0)
}

/**
 * Anciennes pages (sans marqueurs kvt-rich) : sections collées après le footer
 * de page → replacées juste avant lui, dans leur ordre. Le footer de page est
 * le dernier <footer> hors de toute <section> (les <footer> de citations sont
 * dans une section). Scripts, styles et barres fixes restent où ils sont.
 */
export function moveTrailingSectionsBeforeFooter(html: string): string {
  const lastClose = html.search(/<\/footer\s*>(?![\s\S]*<\/footer\s*>)/i)
  if (lastClose === -1) return html
  const footerStart = html.lastIndexOf('<footer', lastClose)
  if (footerStart === -1 || sectionDepthAt(html, footerStart) !== 0) return html
  const afterFooter = html.indexOf('>', lastClose) + 1

  const blocks: string[] = []
  let rest = html.slice(0, afterFooter)
  let cursor = afterFooter
  const open = /<section\b/gi
  open.lastIndex = afterFooter
  for (let m = open.exec(html); m; m = open.exec(html)) {
    const end = matchingClose(html, m.index, 'section')
    if (end === -1) break
    rest += html.slice(cursor, m.index)
    blocks.push(html.slice(m.index, end))
    cursor = end
    open.lastIndex = end
  }
  if (blocks.length === 0) return html
  rest += html.slice(cursor)
  return rest.slice(0, footerStart) + blocks.join('\n') + '\n' + rest.slice(footerStart)
}

// Libellés chiffrés imprimés par les anciens gabarits (avant le 06/12) :
// délais, seuils et durées de garantie que le marchand n'a jamais fixés.
// {n} = nombre en dur passé par le gabarit. Clé = libellé actuel (sans chiffre).
const OLD_POLICY_LABELS: Record<string, Partial<Record<string, string>>> = {
  'trust.fromAmount': {
    fr: "Dès {n}€ d'achat", en: 'From €{n} purchase', es: 'Desde {n}€ de compra', de: 'Ab {n}€ Einkauf',
    it: 'Da {n}€ di spesa', pt: 'A partir de {n}€ de compra', nl: 'Vanaf {n}€ aankoop', ar: 'من {n}€ للشراء', zh: '满{n}欧元起',
  },
  'trust.returnDays': {
    fr: 'Retour {n}j', en: '{n}-day return', es: 'Devolución {n}d', de: '{n} Tage Rückgabe',
    it: 'Reso {n}g', pt: 'Devolução {n}d', nl: '{n} dagen retour', ar: 'إرجاع خلال {n} يومًا', zh: '{n}天退货',
  },
  'trust.returnDaysShort': { fr: '{n}j', it: '{n}g', de: '{n}T', ar: '{n} ي' },
  'trust.expressHours': {
    fr: 'Express {n}h', en: 'Express {n}h', es: 'Exprés {n}h', de: 'Express {n}Std',
    it: 'Express {n}h', pt: 'Expresso {n}h', nl: 'Express {n}u', ar: 'سريع خلال {n} ساعة', zh: '{n}小时特快',
  },
  'trust.warrantyYears': {
    fr: 'Garantie {n} ans', en: '{n}-year warranty', es: 'Garantía de {n} años', de: '{n} Jahre Garantie',
    it: 'Garanzia di {n} anni', pt: 'Garantia de {n} anos', nl: '{n} jaar garantie', ar: 'ضمان {n} سنوات', zh: '{n}年保修',
  },
  'bespoke.badge.warranty2y': { ar: 'ضمان لمدة عامين' },
  'hero.guarantee30': {
    fr: 'Garantie 30 jours', en: '30-day guarantee', es: 'Garantía de 30 días',
    de: '30 Tage Garantie', it: 'Garanzia di 30 giorni', pt: 'Garantia de 30 dias',
    nl: '30 dagen garantie', ar: 'ضمان 30 يومًا', zh: '30天保证',
  },
  'trust.fastShipping48h': {
    fr: 'Livraison rapide 48h', en: 'Fast shipping in 48h', es: 'Envío rápido en 48h',
    de: 'Schneller Versand in 48h', it: 'Spedizione rapida in 48h', pt: 'Envio rápido em 48h',
    nl: 'Snelle levering binnen 48u', ar: 'شحن سريع خلال 48 ساعة', zh: '48小时快速配送',
  },
}

function policyPattern(label: string): string {
  return label
    .split('{n}')
    .map((part) =>
      part
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/'/g, "(?:'|&#39;|&#x27;|&apos;|’)")
        .replace(/ /g, '\\s+'),
    )
    .join('\\d{1,4}')
}

const OLD_POLICY_RULES = Object.entries(OLD_POLICY_LABELS).flatMap(([key, byLang]) =>
  Object.entries(byLang).map(([lang, label]) => ({
    key,
    lang,
    re: new RegExp(`^${policyPattern(label ?? '')}$`, 'i'),
  })),
)

/**
 * Nœud texte entier égal à un ancien libellé chiffré (« Dès 50€ d'achat »,
 * « Retour 30j », « Garantie 2 ans »…) → libellé actuel sans chiffre, dans la
 * langue du libellé trouvé. Un texte libre qui contient ces mots ne bouge pas.
 */
export function neutralizeInventedPolicies(html: string): string {
  return html.replace(/>([^<>]{2,60})</g, (match, raw: string) => {
    const text = raw.trim()
    if (!/\d/.test(text)) return match
    const rule = OLD_POLICY_RULES.find((r) => r.re.test(text))
    if (!rule) return match
    const label = t(rule.lang, rule.key)
    const upper = text === text.toUpperCase() && text !== text.toLowerCase()
    const pre = raw.slice(0, raw.length - raw.trimStart().length)
    const post = raw.slice(raw.trimEnd().length)
    return `>${pre}${escapeHtml(upper ? label.toUpperCase() : label)}${post}<`
  })
}

/** Passe complète, idempotente, sur un HTML de page déjà rendu. */
export function upgradeLegacyHtml(html: string, ctx: LegacyHtmlContext = {}): string {
  if (!html) return html
  const lang = ctx.lang || htmlLang(html) || 'fr'
  let out = neutralizeInventedPolicies(translateRawI18nKeys(html, lang))
  out = moveTrailingSectionsBeforeFooter(moveRichSectionsBeforeFooter(out))
  out = replaceStockImages(out, ctx.images)
  out = addCurrencyToBarePrices(out, lang, [ctx.price, ctx.originalPrice], ctx.currency)
  return injectCompatCss(out)
}
