import type { SectionInstance } from '@/types/editor'
import { TEMPLATES } from '@/lib/templates'
import { renderPageForExport } from '@/lib/pages/export-page'
import { isV3Style } from '@/lib/pages/v3-page'
import { buildJsonForDb, getNestedValue, PRODUCT_PANEL_ID } from '../store'
import type { FieldDef, SectionSchema } from './schemas'

// Un gabarit rend lui-même certaines sections (nom d'un avis absent, trois
// atouts au lieu de six, pas de réglage de fond…) : le même champ agit sur un
// gabarit et pas sur un autre. Plutôt qu'une liste à tenir pour 43 gabarits,
// on rend la page avec et sans une valeur témoin : seul un champ qui change
// l'export est proposé.

type EditorData = Parameters<typeof buildJsonForDb>[0]

const TEMPLATE_IDS = new Set<string>(TEMPLATES.map(tpl => tpl.id))
const isKnown = (templateId: string) => TEMPLATE_IDS.has(templateId) || isV3Style(templateId)

export const PROBE_TEXT = 'Kvtprobe'

/** Valeur témoin, forcément différente de la valeur actuelle. */
export function probeValue(field: FieldDef, current: unknown): unknown {
  switch (field.type) {
    case 'image':   return 'https://example.com/kvtprobe.png'
    case 'color':   return current === '#123456' ? '#654321' : '#123456'
    case 'density': return current === 'lg' ? 'sm' : 'lg'
    case 'toggle':  return !current
    case 'multi': {
      const list = Array.isArray(current) ? current : []
      return field.options?.map(o => o.value).filter(v => (list.length === 0 ? v === 'alma' : !list.includes(v)))
    }
    case 'select': {
      const other = field.options?.find(o => o.value !== String(current ?? ''))?.value
      return field.valueType === 'number' ? Number(other) : other
    }
    default:        return PROBE_TEXT
  }
}

/** État de l'éditeur après modification d'un champ. */
export function withFieldValue(data: EditorData, sectionId: string, field: FieldDef, value: unknown): EditorData {
  if (field.target === 'visualSettings') {
    return { ...data, visualSettings: { ...data.visualSettings, [sectionId]: { ...data.visualSettings[sectionId], [field.key]: value } } }
  }
  return { ...data, sectionData: { ...data.sectionData, [sectionId]: { ...data.sectionData[sectionId], [field.key]: value } } }
}

function exportHtml(data: EditorData): string {
  // Prix et lien fournis : seul le rendu compte ici, pas les blocages.
  const json = buildJsonForDb(data) as Record<string, unknown>
  const product = json.product as { price?: unknown } | undefined
  const res = renderPageForExport({
    html_content: null,
    json_content: {
      ...json,
      ...(isV3Style(data.templateId)
        ? { product: { ...product, price: product?.price || '10' } }
        : { price: json.price || '10' }),
      buy_url: json.buy_url || 'https://example.com/p',
    },
  })
  return res.ok ? res.html : ''
}

/** Une ligne au-delà de la suivante créerait des trous dans la liste. */
function isReachable(json: Record<string, unknown>, key: string): boolean {
  const parts = key.split('.')
  return parts.every((part, i) => {
    if (!/^\d+$/.test(part)) return true
    const list = getNestedValue(json, parts.slice(0, i).join('.'))
    return Number(part) <= (Array.isArray(list) ? list.length : 0)
  })
}

export function currentFieldValue(data: EditorData, json: Record<string, unknown>, sectionId: string, field: FieldDef): unknown {
  return field.target === 'visualSettings'
    ? (data.visualSettings[sectionId] as Record<string, unknown> | undefined)?.[field.key]
    : getNestedValue(json, field.key)
}

/** Schéma réduit aux champs qui modifient réellement la page. */
export function effectiveSchema(data: EditorData, section: Pick<SectionInstance, 'id'>, schema: SectionSchema): SectionSchema {
  if (!isKnown(data.templateId)) return schema
  // Section masquée : on montre ses champs comme si elle était affichée.
  const shown: EditorData = {
    ...data,
    sectionOrder: data.sectionOrder.map(s => (s.id === section.id ? { ...s, visible: true } : s)),
  }
  const json = buildJsonForDb(shown) as Record<string, unknown>
  const base = exportHtml(shown)
  const acts = (field: FieldDef): boolean => {
    if (field.target !== 'visualSettings' && !isReachable(json, field.key)) return false
    try {
      const value = probeValue(field, currentFieldValue(shown, json, section.id, field))
      const html = exportHtml(withFieldValue(shown, section.id, field, value))
      return html !== '' && html !== base
    } catch {
      return false
    }
  }
  return {
    ...schema,
    groups: schema.groups.map(g => ({ ...g, fields: g.fields.filter(acts) })).filter(g => g.fields.length > 0),
  }
}

/** Le gabarit affiche-t-il ce texte du panneau Produit ? */
export function textFieldActs(data: EditorData, path: string): boolean {
  if (!isKnown(data.templateId)) return true
  try {
    return exportHtml(withFieldValue(data, PRODUCT_PANEL_ID, { key: path, type: 'text', label: '' }, PROBE_TEXT)) !== exportHtml(data)
  } catch {
    return true
  }
}
