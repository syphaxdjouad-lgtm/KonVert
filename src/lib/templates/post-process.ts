import type { LandingPageData } from '@/types'
import { RICH_START_MARKER, RICH_END_MARKER } from './sections'

// Corrections structurelles appliquées à TOUS les templates par renderTemplate,
// plutôt que dans chacun des 43 fichiers (QA prod 05/12, version 8b9a326).

/**
 * Le footer doit rester le dernier bloc de la page. Plusieurs templates
 * concatènent renderRichSections après leur footer : on replace alors le bloc
 * riche juste avant la balise <footer> de la page (même parent, même style).
 */
export function moveRichSectionsBeforeFooter(html: string): string {
  const start = html.indexOf(RICH_START_MARKER)
  if (start === -1) return html
  const endMarker = html.indexOf(RICH_END_MARKER, start)
  if (endMarker === -1) return html
  const end = endMarker + RICH_END_MARKER.length

  // Footer de page = dernier <footer> situé avant le bloc riche (les <footer>
  // internes aux citations de témoignages précèdent le footer de page).
  const footerStart = html.lastIndexOf('<footer', start)
  if (footerStart === -1 || html.indexOf('</footer>', footerStart) > start) return html

  const rich = html.slice(start, end)
  const withoutRich = html.slice(0, start) + html.slice(end)
  return withoutRich.slice(0, footerStart) + rich + '\n' + withoutRich.slice(footerStart)
}

// Banques d'images et générateurs de placeholders : jamais sur une page produit.
const STOCK_IMAGE_RE =
  /https?:\/\/(?:images\.unsplash\.com|plus\.unsplash\.com|source\.unsplash\.com|images\.pexels\.com|(?:via\.)?placeholder\.com|placehold\.co|picsum\.photos)[^"'\s)<>]*/gi

/**
 * Remplace chaque image de banque d'images par une vraie image du produit
 * (cycle sur la liste ; une même URL stock reçoit toujours la même image).
 * Sans aucune image produit, le HTML est laissé tel quel.
 */
export function replaceStockImages(html: string, images: readonly string[] | undefined): string {
  const isStock = new RegExp(STOCK_IMAGE_RE.source, 'i')
  const real = (images ?? []).filter((src) => typeof src === 'string' && src.trim() !== '' && !isStock.test(src))
  if (real.length === 0) return html
  const assigned = new Map<string, string>()
  return html.replace(STOCK_IMAGE_RE, (url) => {
    let src = assigned.get(url)
    if (!src) {
      src = real[assigned.size % real.length] as string
      assigned.set(url, src)
    }
    return src
  })
}

export function finalizePageHtml(html: string, data: LandingPageData): string {
  return replaceStockImages(moveRichSectionsBeforeFooter(html), data.images)
}
