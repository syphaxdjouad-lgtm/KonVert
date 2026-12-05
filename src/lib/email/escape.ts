import { escapeAttr } from '@/lib/utils/html'
import { decodeHtmlEntities } from '@/lib/security/sanitize'

// Échappement des valeurs dynamiques interpolées dans les emails HTML
// (nom, titre produit, domaine, URL…). Échappe & < > " ' pour couvrir texte
// et attributs. Toute valeur non constante passe par ici avant interpolation.
export function escapeHtml(input: unknown): string {
  if (input === null || input === undefined) return ''
  return escapeAttr(String(input))
}

// Valeur parfois déjà échappée en amont (titres scrapés) : on décode d'abord
// pour éviter le double échappement visible (`&amp;amp;`), puis on ré-échappe.
export function escapeDecoded(input: unknown): string {
  return escapeHtml(decodeHtmlEntities(input))
}

// Sujet d'email = texte brut : pas d'entité HTML, pas de balise, pas de saut
// de ligne (injection d'en-tête), longueur bornée.
export function plainText(input: unknown, max = 120): string {
  if (input === null || input === undefined) return ''
  return decodeHtmlEntities(input)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}
