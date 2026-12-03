import { DEFAULT_SECTION_ORDER_V3, type V3SectionKey } from '@/lib/sections-v3'

// ─── Adaptive sections (V3) ────────────────────────────────────────────────
// Garde-fou de rendu indépendant de l'IA : retire les sections discouraged de
// l'ordre par défaut puis tronque à `max`, en priorisant les sections
// recommandées par la policy. Appliqué même si DeepSeek ignore la consigne du
// system prompt (le schema V3 impose de toujours produire les 13 champs JSON).
// Extrait de route.ts pour être testable (un handler App Router n'accepte pas
// d'exports arbitraires).
export function buildV3SectionOrder(
  recommended: V3SectionKey[],
  discouraged: V3SectionKey[],
  max: number,
): V3SectionKey[] {
  const discouragedSet = new Set(discouraged)
  const remaining = DEFAULT_SECTION_ORDER_V3.filter(key => !discouragedSet.has(key))
  if (remaining.length <= max) return remaining

  // La priorité décide QUELLES sections on garde, jamais leur position :
  // le rendu suit toujours DEFAULT_SECTION_ORDER_V3 (sinon FAQ/avis
  // remontaient au milieu de la page, avant la galerie).
  const recommendedSet = new Set(recommended)
  const prioritized = remaining.filter(key => recommendedSet.has(key))
  const rest = remaining.filter(key => !recommendedSet.has(key))
  const kept = new Set([...prioritized, ...rest].slice(0, max))
  return remaining.filter(key => kept.has(key))
}
