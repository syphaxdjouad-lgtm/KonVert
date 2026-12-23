// Ce qu'un visiteur voit d'un HTML enregistré, sans navigateur (l'export et la
// publication le vérifient aussi côté serveur). Cascade réduite à ce qui cache
// un bouton : règles simples, héritage par les parents, largeur d'écran.

/** Écrans contrôlés : téléphone et ordinateur. */
export const SCREEN_WIDTHS = [375, 1280] as const

export interface ScreenInfo {
  /** Visible à chaque largeur de SCREEN_WIDTHS. */
  visible: boolean[]
  /** Fond plein : dessiné comme un bouton d'action. */
  filled: boolean
}

type Decls = Map<string, { value: string; important: boolean }>
interface Compound { tag?: string; id?: string; classes: string[] }
interface Rule { order: number; path: Compound[]; weight: number; decls: Decls; min: number; max: number }
interface Element extends Compound { tag: string; hidden: boolean[] }

const PROPS = /^(?:display|visibility|opacity|pointer-events|animation(?:-name)?|background(?:-color|-image)?)$/
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const TOKEN_RE = /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>|<(\/?)([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi
// Barre d'achat des gabarits : un script la fait apparaître, et l'ancien
// éditeur retire les scripts. Elle ne prouve donc jamais qu'on peut acheter.
const SCRIPTED_IDS = new Set(['kvt-sticky-wrapper'])

function parseDecls(raw: string): Decls {
  const decls: Decls = new Map()
  for (const part of raw.split(/;(?![^(]*\))/)) {
    const at = part.indexOf(':')
    const name = part.slice(0, at).trim().toLowerCase()
    if (at < 1 || !PROPS.test(name)) continue
    const value = part.slice(at + 1).trim().toLowerCase()
    decls.set(name, { value: value.replace(/\s*!important$/, ''), important: value.endsWith('!important') })
  }
  return decls
}

/** « .a #b.c » → parties ; null si un état ou un attribut entre en jeu. */
function parseSelector(selector: string): Compound[] | null {
  if (/[:[+~*]/.test(selector)) return null
  const path = selector.replace(/>/g, ' ').trim().split(/\s+/).map((part): Compound => ({
    tag: /^[a-z][\w-]*/i.exec(part)?.[0].toLowerCase(),
    id: /#([\w-]+)/.exec(part)?.[1],
    classes: [...part.matchAll(/\.([\w-]+)/g)].map((m) => m[1]!),
  }))
  return path.length > 0 && path[0] ? path : null
}

/** Largeurs où un bloc @media s'applique ; null s'il ne s'agit pas d'écran. */
function mediaRange(query: string): [number, number] | null {
  if (/\bprint\b|prefers-|orientation|hover|,|\bnot\b/i.test(query)) return null
  const px = (name: string) => [...query.matchAll(new RegExp(`${name}\\s*:\\s*([\\d.]+)px`, 'gi'))].map((m) => Number(m[1]))
  return [Math.max(0, ...px('min-width')), Math.min(Infinity, ...px('max-width'))]
}

function parseCss(css: string, rules: Rule[], min = 0, max = Infinity): void {
  let from = 0
  while (from < css.length) {
    const open = css.indexOf('{', from)
    if (open === -1) return
    let depth = 1
    let end = open + 1
    while (end < css.length && depth > 0) {
      const c = css[end++]
      if (c === '{') depth++
      else if (c === '}') depth--
    }
    const head = css.slice(from, open).split(';').pop()!.trim()
    const body = css.slice(open + 1, end - 1)
    from = end
    if (/^@media\b/i.test(head)) {
      const range = mediaRange(head)
      if (range) parseCss(body, rules, Math.max(min, range[0]), Math.min(max, range[1]))
    } else if (/^@(?:supports|layer)\b/i.test(head)) {
      parseCss(body, rules, min, max)
    } else if (!head.startsWith('@')) {
      const decls = parseDecls(body)
      if (decls.size === 0) continue
      for (const selector of head.split(',')) {
        const path = parseSelector(selector)
        if (!path) continue
        const weight = path.reduce((sum, p) => sum + (p.id ? 10_000 : 0) + p.classes.length * 100 + (p.tag ? 1 : 0), 0)
        rules.push({ order: rules.length, path, weight, decls, min, max })
      }
    }
  }
}

const matches = (el: Compound, want: Compound) =>
  (!want.tag || want.tag === el.tag) && (!want.id || want.id === el.id) && want.classes.every((c) => el.classes.includes(c))

function matchesPath(el: Compound, parents: readonly Compound[], path: readonly Compound[]): boolean {
  if (!matches(el, path[path.length - 1]!)) return false
  let i = path.length - 2
  for (let p = parents.length - 1; p >= 0 && i >= 0; p--) if (matches(parents[p]!, path[i]!)) i--
  return i < 0
}

const attr = (raw: string, name: string): string | null => {
  const m = new RegExp(`(?:^|\\s)${name}(?:\\s*=\\s*("[^"]*"|'[^']*'|[^\\s"'>]+))?(?=[\\s/]|$)`, 'i').exec(raw)
  return m ? (m[1] ?? '').replace(/^["']|["']$/g, '') : null
}

const NO_FILL_RE = /^(?:none|initial|inherit|unset|revert|transparent|(?:rgba|hsla)\([^)]*,\s*0(?:\.0+)?\))?(?:\s|$)/

/** Liens et boutons du HTML, par position de leur balise ouvrante. */
export function readScreen(html: string): Map<number, ScreenInfo> {
  const rules: Rule[] = []
  const scripted = /<script\b/i.test(html)
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)) parseCss(m[1]!.replace(/\/\*[\s\S]*?\*\//g, ''), rules)
  // Règles rangées par ce que vise leur dernière partie : sans cela, une grosse
  // page se lit en plusieurs secondes.
  const byTarget = new Map<string, Rule[]>()
  for (const r of rules) {
    const last = r.path[r.path.length - 1]!
    const key = last.id ? `#${last.id}` : last.classes[0] ? `.${last.classes[0]}` : last.tag ?? '*'
    const list = byTarget.get(key)
    if (list) list.push(r)
    else byTarget.set(key, [r])
  }
  const found = new Map<number, ScreenInfo>()
  const stack: Element[] = []

  for (const m of html.matchAll(TOKEN_RE)) {
    const tag = m[3]?.toLowerCase()
    if (!tag) continue // commentaire, script ou style
    if (m[2]) {
      const at = stack.findLastIndex((el) => el.tag === tag)
      if (at !== -1) stack.length = at
      continue
    }
    const raw = m[4] ?? ''
    const el: Element = { tag, id: attr(raw, 'id') ?? undefined, classes: (attr(raw, 'class') ?? '').split(/\s+/).filter(Boolean), hidden: [] }
    const inline = parseDecls(attr(raw, 'style') ?? '')
    const own = ['*', tag, ...new Set(el.classes.map((c) => `.${c}`)), `#${el.id}`]
      .flatMap((key) => byTarget.get(key) ?? [])
      .filter((r) => matchesPath(el, stack, r.path))
      .sort((a, b) => a.order - b.order)
    const at = (width: number) => {
      const won = new Map<string, { value: string; rank: number }>()
      const put = (decls: Decls, weight: number) => decls.forEach(({ value, important }, name) => {
        const rank = weight + (important ? 1e9 : 0)
        if (rank >= (won.get(name)?.rank ?? -1)) won.set(name, { value, rank })
      })
      for (const r of own) if (width >= r.min && width <= r.max) put(r.decls, r.weight)
      put(inline, 1e6)
      return (name: string) => won.get(name)?.value ?? ''
    }
    const parent = stack[stack.length - 1]
    let filled = false
    el.hidden = SCREEN_WIDTHS.map((width, i) => {
      const style = at(width)
      filled ||= ['background', 'background-color', 'background-image'].some((name) => style(name) !== '' && !NO_FILL_RE.test(style(name)))
      return !!parent?.hidden[i] || attr(raw, 'hidden') !== null || tag === 'noscript' || tag === 'template' || SCRIPTED_IDS.has(el.id ?? '') ||
        style('display') === 'none' || style('visibility') === 'hidden' || style('pointer-events') === 'none' ||
        // Transparent, sauf si une animation ou un script gardé le fait apparaître.
        (!scripted && /^0?\.?0+%?$/.test(style('opacity')) && !/[a-z]/.test((style('animation-name') || style('animation')).replace(/\b(?:none|initial)\b/g, '')))
    })
    if (tag === 'a' || tag === 'button') found.set(m.index, { visible: el.hidden.map((h) => !h), filled })
    if (!VOID.has(tag) && !raw.trimEnd().endsWith('/')) stack.push(el)
  }
  return found
}
