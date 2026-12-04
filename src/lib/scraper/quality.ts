import type { ScrapedProduct } from '@/types'
import { isGenericDomainTitle } from './providers/_shared'
import { decodeBasicEntities, isJunkText } from './junk'
import { normalizeProductImages } from './images'
import { safeImageUrl } from '@/lib/security/sanitize'

// ─── Contrôle qualité d'un résultat de scraping ─────────────────────────────
// Un fournisseur peut répondre 200 avec une page d'habillage (anti-bot,
// redirection régionale, rendu JS incomplet). Avant ce module, la cascade
// acceptait un titre vide dès qu'une image traînait (cas prod 04/12/2026 :
// title "" + description = widget AliExpress, renvoyé en success:true).

export type QualityVerdict = { ok: true } | { ok: false; reason: string }

/** Images exploitables : URL http(s), pleine taille, sans doublon. */
export function usableImages(images: unknown): string[] {
  if (!Array.isArray(images)) return []
  const safe = images
    .map((img) => (typeof img === 'string' ? safeImageUrl(img) : null))
    .filter((img): img is string => img !== null)
  return normalizeProductImages(safe)
}

export function assessScrapedProduct(p: ScrapedProduct): QualityVerdict {
  const title = decodeBasicEntities(p.title ?? '').replace(/\s+/g, ' ').trim()
  if (!title) return { ok: false, reason: 'titre vide' }
  if (title.length < 5) return { ok: false, reason: 'titre trop court' }
  if (isGenericDomainTitle(title)) return { ok: false, reason: `titre générique « ${title} »` }
  if (isJunkText(title)) return { ok: false, reason: 'titre = texte de navigation ou anti-bot' }

  if (isJunkText(p.description)) return { ok: false, reason: 'description = widget ou menu de la plateforme' }

  if (usableImages(p.images).length === 0) return { ok: false, reason: 'aucune image pleine taille' }

  return { ok: true }
}

/** Retire le texte parasite pour qu'un résultat partiel ne pollue jamais le wizard. */
export function stripJunk(p: ScrapedProduct): ScrapedProduct {
  return {
    ...p,
    title: isJunkText(p.title) ? '' : p.title,
    description: isJunkText(p.description) ? '' : p.description,
    images: usableImages(p.images),
  }
}
