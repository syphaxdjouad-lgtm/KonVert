// Liens Instagram / TikTok réellement présents sur la page scrapée.
// La section « Communauté » des pages générées ne s'affiche que si au moins
// un vrai lien est trouvé (QA 2026-12-05 : boutons Instagram/TikTok
// affichés sans aucun compte dans la source).

const INSTAGRAM = /https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{2,30})\/?(?=["'\s)<>?#]|$)/g
const TIKTOK = /https?:\/\/(?:www\.)?tiktok\.com\/@([A-Za-z0-9._]{2,24})\/?(?=["'\s)<>?#]|$)/g
// Chemins Instagram qui ne sont pas un compte
const IG_RESERVED = new Set(['p', 'reel', 'reels', 'explore', 'accounts', 'stories', 'share', 'direct', 'tv', 'about', 'developer', 'legal'])

export function extractSocialLinks(text: string | null | undefined): string[] {
  if (!text) return []
  const out = new Set<string>()
  for (const m of text.matchAll(INSTAGRAM)) {
    const handle = m[1]!.toLowerCase()
    if (!IG_RESERVED.has(handle)) out.add(`https://www.instagram.com/${m[1]}/`)
  }
  for (const m of text.matchAll(TIKTOK)) out.add(`https://www.tiktok.com/@${m[1]}`)
  return [...out].slice(0, 4)
}

/** Ne garde que des URLs de profil canoniques (anti-injection d'href). */
export function sanitizeSocialLinks(links: unknown): string[] {
  if (!Array.isArray(links)) return []
  return extractSocialLinks(links.filter((l): l is string => typeof l === 'string').join(' '))
}
