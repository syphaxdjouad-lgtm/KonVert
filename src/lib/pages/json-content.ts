// ─── json_content persisté pour une page ────────────────────────────────────
// Bug prod 04/12/2026 : l'éditeur passait son état (_editor_state : ordre,
// sections masquées, réglages visuels) dans jsonForDb, mais la sauvegarde du
// wizard l'ignorait et réécrivait landingData seul. Au rechargement,
// hydrateFromPage retombait sur le mode legacy (visible = « la section a des
// données ») : la section masquée réapparaissait, et les anciennes aussi.

export type PageJsonInput = {
  /** jsonForDb construit par l'éditeur (buildJsonForDb), s'il y en a un. */
  editorJson?: object | null
  /** Données de page côté wizard (fallback quand l'éditeur n'a rien fourni). */
  landingData?: object | null
  /** null : page ouverte sans gabarit connu, à ne pas lui en inventer un. */
  templateSlug: string | null
  soloAccent?: string | null
}

export function buildPageJsonContent({ editorJson, landingData, templateSlug, soloAccent }: PageJsonInput): Record<string, unknown> {
  const accentField = templateSlug === 'etec-solo' && soloAccent ? { _solo_accent: soloAccent } : {}
  const base = (editorJson ?? landingData ?? {}) as Record<string, unknown>
  const slug = typeof base._template_slug === 'string' && base._template_slug ? base._template_slug : templateSlug
  return {
    ...base,
    ...(slug ? { _template_slug: slug } : {}),
    ...accentField,
  }
}
