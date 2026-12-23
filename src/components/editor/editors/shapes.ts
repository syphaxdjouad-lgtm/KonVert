// Forme attendue par le rendu pour les données créées depuis l'éditeur. Sans
// elle, remplir le seul titre d'un nouvel avis affichait « undefined » à la
// place des autres textes.

type Shape = Record<string, unknown>

const OBJECTS: Record<string, Shape> = {
  story:                 { problem: '', agitation: '', solution: '', transformation: '' },
  unique_mechanism:      { name: '', description: '', proof: '' },
  comparison:            { without: [], with: [] },
  competitor_comparison: { criteria: [], us: { name: '', values: [] }, them: [] },
  social_proof:          { customers: '', rating: '', sold: '' },
  founder_note:          { name: '', role: '', message: '' },
  guarantee:             { title: '', description: '', duration: '' },
  value_stack:           { items: [], total: '', you_pay: '', savings: '' },
  community_callout:     { title: '', description: '', cta: '' },
}

const ITEMS: Record<string, Shape> = {
  target_audience:     { profile: '', pain: '' },
  features:            { icon: '✓', title: '', description: '' },
  how_it_works:        { step: 0, title: '', description: '' },
  before_after:        { before: '', after: '' },
  testimonials:        { name: '', rating: 5, text: '' },
  risk_reversal:       { icon: '✓', title: '', description: '' },
  bonuses:             { title: '', description: '', value: '' },
  objections:          { objection: '', response: '' },
  'value_stack.items': { label: '', value: '' },
}

const isObject = (v: unknown): v is Shape => typeof v === 'object' && v !== null && !Array.isArray(v)

function fillItems(list: unknown, shape: Shape): unknown {
  if (!Array.isArray(list)) return list
  return Array.from(list, (item, i) => ({
    ...shape,
    ...('step' in shape ? { step: i + 1 } : {}),
    ...(isObject(item) ? item : {}),
  }))
}

/** Complète (en place) les blocs touchés par les chemins modifiés. */
export function fillEditedShapes(data: Record<string, unknown>, paths: readonly string[]): void {
  for (const root of new Set(paths.map(p => p.split('.')[0] ?? ''))) {
    if (OBJECTS[root] && isObject(data[root])) data[root] = { ...structuredClone(OBJECTS[root]), ...data[root] }
    // Image ou mention vidée : retirée, jamais de case vide dans la page.
    if (root === 'images' || root === 'press_mentions') {
      const list = data[root]
      if (Array.isArray(list)) data[root] = list.filter(v => typeof v === 'string' && v.trim() !== '')
    }
    if (ITEMS[root]) data[root] = fillItems(data[root], ITEMS[root])
    if (root === 'value_stack' && isObject(data.value_stack)) {
      data.value_stack.items = fillItems(data.value_stack.items, ITEMS['value_stack.items']!)
    }
  }
}
