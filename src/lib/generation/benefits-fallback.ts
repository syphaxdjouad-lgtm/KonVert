// Filet « bénéfices vides » (prod 05/12) : DeepSeek renvoie parfois
// benefits: [] ou le fact-guard retire tous les items (chiffres non sourcés).
// Les templates affichaient alors leurs bénéfices de démo (« Puce IA
// embarquée », « 72h d'autonomie »…) qui décrivent un AUTRE produit.
//
// Ordre de repli, toujours ancré sur le vrai produit :
//   1. titres des features déjà générées (même langue, déjà passées au guard)
//   2. mini-call DeepSeek ciblé sur titre + description scrapés, repassé au guard
//   3. [] → les templates masquent la liste (jamais de démo)

import type { LandingPageData, ScrapedProduct } from '@/types'
import { LANGUAGE_NAMES } from '@/lib/i18n/languages'
import { buildSourceFacts, hasUnsupportedClaim } from './fact-guard'

const MAX_BENEFITS = 4

function nonEmpty(list: Array<string | undefined> | undefined): string[] {
  return (list ?? []).map((s) => (s ?? '').trim()).filter(Boolean)
}

export function benefitsFromFeatures(data: LandingPageData): string[] {
  return nonEmpty((data.features ?? []).map((f) => f.title)).slice(0, MAX_BENEFITS)
}

export async function requestBenefitsFromSource(
  product: ScrapedProduct,
  language: string,
  apiKey: string,
): Promise<string[]> {
  const langName = LANGUAGE_NAMES[language] || 'français'
  const description = (product.description ?? '').replace(/<[^>]+>/g, ' ').slice(0, 1500)
  const res = await fetch('https://api.deepseek.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: 'deepseek-chat',
      max_tokens: 300,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Tu rédiges les bénéfices d\'une fiche produit. Réponds en JSON {"benefits": string[]}. ' +
            '3 à 4 bénéfices, 15 mots max chacun, tirés UNIQUEMENT des données produit fournies. ' +
            'Aucun chiffre, aucune garantie, livraison, certification, avis ou urgence absents des données.',
        },
        {
          role: 'user',
          content: `Langue de sortie : ${langName}\nNom : ${product.title}\nDescription : ${description}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) return []
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
  const parsed = JSON.parse(json.choices?.[0]?.message?.content ?? '{}') as { benefits?: unknown }
  return Array.isArray(parsed.benefits)
    ? nonEmpty(parsed.benefits.filter((b): b is string => typeof b === 'string'))
    : []
}

/**
 * Garantit que `benefits` décrit le vrai produit : jamais vide si on peut
 * l'éviter, jamais inventé. Ne throw jamais (le repli est un bonus).
 */
export async function ensureProductBenefits(
  data: LandingPageData,
  product: ScrapedProduct,
  options: { language: string; apiKey: string },
): Promise<LandingPageData> {
  if (nonEmpty(data.benefits).length > 0) return data

  const fromFeatures = benefitsFromFeatures(data)
  if (fromFeatures.length > 0) return { ...data, benefits: fromFeatures }

  try {
    const src = buildSourceFacts(product)
    const fresh = (await requestBenefitsFromSource(product, options.language, options.apiKey))
      .filter((b) => !hasUnsupportedClaim(b, src))
      .slice(0, MAX_BENEFITS)
    return { ...data, benefits: fresh }
  } catch {
    return { ...data, benefits: [] }
  }
}
