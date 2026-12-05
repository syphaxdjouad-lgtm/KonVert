// Valide le paramètre `?next=` du login avant de s'en servir comme cible de
// redirection. N'accepte qu'un chemin interne au dashboard : tout le reste
// (URL absolue, `//evil.com`, `/\evil.com`, schéma, chemin hors dashboard)
// retombe sur le défaut, pour ne jamais créer d'open redirect.

const DEFAULT_NEXT = '/dashboard'

export function safeNextPath(raw: string | null | undefined, fallback: string = DEFAULT_NEXT): string {
  if (!raw) return fallback
  const value = raw.trim()
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback
  // Caractères de contrôle (tab, retour ligne…) : les navigateurs les
  // retirent, ce qui peut transformer "/\t/evil.com" en "//evil.com".
  for (const ch of value) {
    const code = ch.charCodeAt(0)
    if (code < 0x20 || code === 0x7f) return fallback
  }
  if (value !== '/dashboard' && !value.startsWith('/dashboard/') && !value.startsWith('/dashboard?')) {
    return fallback
  }
  return value
}

// Cible de redirection vers /login pour un visiteur non connecté qui demandait
// `requested` (chemin + query). Le chemin n'est transmis que s'il passe
// safeNextPath : sinon simple /login, sans paramètre.
export function loginRedirectPath(requested: string): string {
  const next = safeNextPath(requested, '')
  if (!next || next === DEFAULT_NEXT) return '/login'
  return `/login?next=${encodeURIComponent(next)}`
}
