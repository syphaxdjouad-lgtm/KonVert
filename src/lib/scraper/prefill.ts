import { decodeBasicEntities, isJunkText } from './junk'

// Préremplissage de la saisie manuelle après un scrape insuffisant.
// Les textes reviennent échappés par cleanProduct (&#39;) et peuvent être du
// texte d'habillage (widget AliExpress) : on décode pour un <input> (React
// échappe à l'affichage) et on jette le parasite plutôt que de le préremplir.

export type ScrapedForPrefill = {
  title?: string | null
  description?: string | null
  price?: string | null
}

export type ManualPrefill = { product_name: string; subtitle: string; price: string }

function cleanText(value: string | null | undefined, max: number): string {
  if (!value || isJunkText(value)) return ''
  return decodeBasicEntities(value).replace(/\s+/g, ' ').trim().slice(0, max)
}

export function manualPrefillFromScrape(scraped: ScrapedForPrefill): ManualPrefill {
  return {
    product_name: cleanText(scraped.title, 200),
    subtitle: cleanText(scraped.description, 200),
    price: scraped.price ?? '',
  }
}
