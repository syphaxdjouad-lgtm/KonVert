import { DEFAULT_SECTION_ORDER_V3 } from '@/lib/sections-v3'
import type { V3SectionKey } from '@/types/v3'
import type { FieldDef, SectionSchema } from './schemas'
import { RATING_OPTIONS, repeat } from './registry'

// Champs des pages V3 : les clés suivent V3PageData (product.*, copy.*).
// Accroche, prix, bouton et lien d'achat sont dans le panneau Produit.
const FIELDS: Record<V3SectionKey, FieldDef[]> = {
  hero: [
    { key: 'copy.brand', type: 'text', label: 'Nom de marque' },
    { key: 'copy.hero.social_proof_fallback', type: 'text', label: 'Phrase de réassurance sous le titre' },
  ],
  gallery: repeat(8, (i, n) => [{ key: `images.${i}`, type: 'image', label: `Image ${n}` }]),
  why_we_love: [{ key: 'copy.why_we_love', type: 'textarea', label: 'Texte', rows: 6 }],
  thoughtfully_designed: repeat(6, (i, n) => [
    { key: `copy.features.${i}.name`, type: 'text', label: `Atout ${n} : titre` },
    { key: `copy.features.${i}.description`, type: 'textarea', label: `Atout ${n} : description` },
  ]),
  best_for: repeat(8, (i, n) => [{ key: `copy.best_for.${i}`, type: 'text', label: `Usage ${n}` }]),
  materials_breakdown: repeat(6, (i, n) => [
    { key: `copy.materials.${i}.name`, type: 'text', label: `Matière ${n} : nom` },
    { key: `copy.materials.${i}.benefit`, type: 'textarea', label: `Matière ${n} : bénéfice` },
  ]),
  how_it_works: repeat(5, (i, n) => [
    { key: `copy.how_it_works.${i}.title`, type: 'text', label: `Étape ${n} : titre` },
    { key: `copy.how_it_works.${i}.description`, type: 'textarea', label: `Étape ${n} : description` },
  ]),
  compare_variants: repeat(8, (i, n) => [{ key: `product.variants.${i}.name`, type: 'text', label: `Variante ${n}` }]),
  reviews_ai_summary: [{ key: 'copy.reviews_summary', type: 'textarea', label: 'Résumé des avis', rows: 5 }],
  reviews: repeat(8, (i, n) => [
    { key: `copy.reviews.${i}.author`, type: 'text', label: `Avis ${n} : nom` },
    { key: `copy.reviews.${i}.rating`, type: 'select', label: `Avis ${n} : note`, options: RATING_OPTIONS, valueType: 'number' },
    { key: `copy.reviews.${i}.title`, type: 'text', label: `Avis ${n} : titre` },
    { key: `copy.reviews.${i}.text`, type: 'textarea', label: `Avis ${n} : texte` },
    { key: `copy.reviews.${i}.date`, type: 'text', label: `Avis ${n} : date` },
  ]),
  press_quote: [
    { key: 'copy.press_quote.quote', type: 'textarea', label: 'Citation' },
    { key: 'copy.press_quote.source', type: 'text', label: 'Source' },
  ],
  care_instructions: [{ key: 'copy.care', type: 'textarea', label: 'Conseils d’entretien' }],
  faq: repeat(8, (i, n) => [
    { key: `copy.faq.${i}.q`, type: 'text', label: `Question ${n}` },
    { key: `copy.faq.${i}.a`, type: 'textarea', label: `Réponse ${n}` },
  ]),
  brand_manifesto: [
    { key: 'copy.manifesto.headline', type: 'text', label: 'Titre' },
    ...repeat(5, (i, n) => [{ key: `copy.manifesto.pillars.${i}`, type: 'text' as const, label: `Valeur ${n}` }]),
  ],
}

export const V3_REGISTRY: SectionSchema[] = DEFAULT_SECTION_ORDER_V3.map(key => ({
  sectionKey: key,
  groups: [{ title: 'Contenu', fields: FIELDS[key] }],
}))
