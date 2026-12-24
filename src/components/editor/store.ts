import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import type { EditorState, SectionInstance, VisualSettings, GlobalStyles, PanelMode, Device } from '@/types/editor'
import type { LandingPageData } from '@/types'
import { DEFAULT_ORDER } from '@/lib/templates/sections'
import type { SectionKey } from '@/lib/templates/sections'
import { isV3Style, v3Sections } from '@/lib/pages/v3-page'
import { isFrozenPage } from '@/lib/pages/render-stored-page'
import { fillEditedShapes } from './editors/shapes'

// Edit form state for SubPanelEdit (C1 minimal)
export interface EditFormState {
  title: string
  subtitle: string
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export type SaveJson = (jsonForDb: object) => Promise<void>

/** Panneau « Produit » : clé réservée dans sectionData et editingSectionId. */
export const PRODUCT_PANEL_ID = '_product'

export type SectionData = Record<string, Record<string, unknown>>

interface EditorActions {
  hydrate: (state: EditorState) => void
  moveSection: (fromIndex: number, toIndex: number) => void
  toggleVisible: (id: string) => void
  removeSection: (id: string) => void
  duplicateSection: (id: string) => void
  setSelectedSection: (id: string | null) => void
  setPanelMode: (mode: PanelMode) => void
  setDevice: (device: Device) => void
  setPanelOpen: (open: boolean) => void
  setSubPanelEditOpen: (open: boolean) => void
  setEditForm: (form: Partial<EditFormState>) => void
  openSubPanelEdit: (sectionId: string) => void
  // ─── C2 actions ──────────────────────────────────────────────────────────
  updateSectionField: (sectionId: string, fieldPath: string, value: unknown) => void
  updateVisualSetting: (sectionId: string, patch: Partial<VisualSettings[string]>) => void
  setSaveStatus: (status: SaveStatus) => void
  scheduleAutoSave: (pageId: string, onSave: SaveJson) => void
  /** Enregistre tout de suite l'état courant. false = échec (statut « error »). */
  saveNow: (onSave: SaveJson) => Promise<boolean>
  /** Rejoue le dernier enregistrement échoué, avec l'état courant. */
  retrySave: () => Promise<boolean>
  /** Envoie sans attendre l'auto-save en attente (page quittée, onglet masqué). */
  flushAutoSave: () => void
  getRenderOverrides: () => { sectionOrder: SectionInstance[]; visualSettings: VisualSettings }
}

interface EditorStore {
  templateId: string
  landingData: LandingPageData
  sectionOrder: SectionInstance[]
  visualSettings: VisualSettings
  globalStyles: GlobalStyles
  selectedSectionId: string | null
  panelMode: PanelMode
  device: Device
  /** Page au contenu gardé tel quel dans son HTML (cf isFrozenPage). */
  frozen: boolean
  // HTML stocké, servi à l'identique pour ces pages. Set par EditorRoot.
  staticHtml: string
  setStaticHtml: (html: string) => void
  // v2 panel state
  panelOpen: boolean
  subPanelEditOpen: boolean
  editingSectionId: string | null
  editForm: EditFormState
  // C2 — édition par section + auto-save
  sectionData: SectionData
  saveStatus: SaveStatus
  lastSavedAt: Date | null
  /** Des modifications ne sont pas encore enregistrées. */
  dirty: boolean
  openProductPanel: () => void
  hydrate: EditorActions['hydrate']
  moveSection: EditorActions['moveSection']
  toggleVisible: EditorActions['toggleVisible']
  removeSection: EditorActions['removeSection']
  duplicateSection: EditorActions['duplicateSection']
  setSelectedSection: EditorActions['setSelectedSection']
  setPanelMode: EditorActions['setPanelMode']
  setDevice: EditorActions['setDevice']
  setPanelOpen: EditorActions['setPanelOpen']
  setSubPanelEditOpen: EditorActions['setSubPanelEditOpen']
  setEditForm: EditorActions['setEditForm']
  openSubPanelEdit: EditorActions['openSubPanelEdit']
  updateSectionField: EditorActions['updateSectionField']
  updateVisualSetting: EditorActions['updateVisualSetting']
  setSaveStatus: EditorActions['setSaveStatus']
  scheduleAutoSave: EditorActions['scheduleAutoSave']
  saveNow: EditorActions['saveNow']
  retrySave: EditorActions['retrySave']
  flushAutoSave: EditorActions['flushAutoSave']
  getRenderOverrides: EditorActions['getRenderOverrides']
}

// ─── Enregistrement ─────────────────────────────────────────────────────────
// Une session = une page ouverte (créée par hydrate). Chaque enregistrement
// fige à la programmation les données ET la destination (closure onSave) :
// lire l'état au déclenchement écrivait la page B dans la ligne de la page A.
const AUTOSAVE_DELAY_MS = 3000
const RETRY_DELAY_MS = 2000

type SaveSession = { seq: number }
type EditorSnapshot = Parameters<typeof buildJsonForDb>[0]
type SaveJob = { session: SaveSession; snapshot: EditorSnapshot; onSave: SaveJson }

let session: SaveSession = { seq: 0 }
let pending: { timer: ReturnType<typeof setTimeout>; job: SaveJob } | null = null
let lastOnSave: SaveJson | null = null

function takePending(): SaveJob | null {
  if (!pending) return null
  clearTimeout(pending.timer)
  const { job } = pending
  pending = null
  return job
}

const emptyLanding: LandingPageData = {
  headline: '', subtitle: '', benefits: [], faq: [],
  cta: '', urgency: '', product_name: '',
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

export const useEditorStore = create<EditorStore>((set, get) => ({
  templateId: '',
  landingData: emptyLanding,
  sectionOrder: [],
  visualSettings: {},
  globalStyles: {},
  selectedSectionId: null,
  panelMode: 'sections',
  device: 'desktop',
  frozen: false,
  staticHtml: '',
  setStaticHtml: (html: string) => set({ staticHtml: html }),
  // v2 panel state
  panelOpen: false,
  subPanelEditOpen: false,
  editingSectionId: null,
  editForm: { title: '', subtitle: '' },
  // C2 — édition + auto-save
  sectionData: {},
  saveStatus: 'idle',
  lastSavedAt: null,
  dirty: false,

  hydrate: (state) => {
    // Page précédente quittée avec une modification en attente : l'enregistrer.
    get().flushAutoSave()
    session = { seq: 0 }
    lastOnSave = null
    set({
    templateId: state.templateId,
    landingData: state.landingData,
    sectionOrder: state.sectionOrder,
    visualSettings: state.visualSettings,
    globalStyles: state.globalStyles,
    frozen: state.frozen ?? false,
    selectedSectionId: null,
    panelOpen: false,
    subPanelEditOpen: false,
    editingSectionId: null,
    editForm: { title: '', subtitle: '' },
    sectionData: {},
    saveStatus: 'idle',
    lastSavedAt: null,
    dirty: false,
    })
  },

  moveSection: (fromIndex, toIndex) => set(state => {
    const order = [...state.sectionOrder]
    if (order.length === 0) return state
    const from = clamp(fromIndex, 0, order.length - 1)
    const to = clamp(toIndex, 0, order.length - 1)
    if (from === to) return state
    const [moved] = order.splice(from, 1)
    order.splice(to, 0, moved)
    return { sectionOrder: order }
  }),

  toggleVisible: (id) => set(state => {
    const idx = state.sectionOrder.findIndex(s => s.id === id)
    if (idx === -1) return state
    const next = [...state.sectionOrder]
    next[idx] = { ...next[idx], visible: !next[idx].visible }
    return { sectionOrder: next }
  }),

  removeSection: (id) => set(state => ({
    sectionOrder: state.sectionOrder.filter(s => s.id !== id),
    selectedSectionId: state.selectedSectionId === id ? null : state.selectedSectionId,
    editingSectionId: state.editingSectionId === id ? null : state.editingSectionId,
    subPanelEditOpen: state.editingSectionId === id ? false : state.subPanelEditOpen,
  })),

  duplicateSection: (id) => set(state => {
    const idx = state.sectionOrder.findIndex(s => s.id === id)
    if (idx === -1) return state
    const original = state.sectionOrder[idx]
    const copy: SectionInstance = { ...original, id: uuidv4() }
    const next = [...state.sectionOrder]
    next.splice(idx + 1, 0, copy)
    return { sectionOrder: next }
  }),

  setSelectedSection: (id) => set(state => ({
    selectedSectionId: id,
    // Auto-open panel when a section is selected
    panelOpen: id !== null ? true : state.panelOpen,
  })),
  setPanelMode: (mode) => set({ panelMode: mode }),
  setDevice: (device) => set({ device }),
  setPanelOpen: (open) => set(state => ({
    panelOpen: open,
    // Close sub-panel when main panel closes
    subPanelEditOpen: open ? state.subPanelEditOpen : false,
    selectedSectionId: open ? state.selectedSectionId : null,
  })),
  setSubPanelEditOpen: (open) => set({ subPanelEditOpen: open }),
  setEditForm: (form) => set(state => ({ editForm: { ...state.editForm, ...form } })),
  // selectedSectionId est mis à jour ici aussi (pas seulement via
  // setSelectedSection) : ouvrir l'éditeur d'une section implique qu'elle est
  // "sélectionnée" — évite d'avoir à appeler les 2 actions à chaque call site
  // (canvas iframe click, liste, kebab "Modifier"...).
  openSubPanelEdit: (sectionId) => set({ selectedSectionId: sectionId, subPanelEditOpen: true, editingSectionId: sectionId }),
  openProductPanel: () => set({ selectedSectionId: null, subPanelEditOpen: true, editingSectionId: PRODUCT_PANEL_ID }),

  // ─── C2 ────────────────────────────────────────────────────────────────────
  updateSectionField: (sectionId, fieldPath, value) => set(state => ({
    sectionData: {
      ...state.sectionData,
      [sectionId]: {
        ...(state.sectionData[sectionId] ?? {}),
        [fieldPath]: value,
      },
    },
  })),

  updateVisualSetting: (sectionId, patch) => set(state => ({
    visualSettings: {
      ...state.visualSettings,
      [sectionId]: {
        ...(state.visualSettings[sectionId] ?? {}),
        ...patch,
      },
    },
  })),

  setSaveStatus: (status) => set({ saveStatus: status }),

  scheduleAutoSave: (_pageId, onSave) => {
    takePending()
    lastOnSave = onSave
    set({ dirty: true })
    const job: SaveJob = { session, snapshot: get(), onSave }
    const timer = setTimeout(() => {
      pending = null
      void runSave(job, true)
    }, AUTOSAVE_DELAY_MS)
    pending = { timer, job }
  },

  saveNow: (onSave) => {
    takePending()
    lastOnSave = onSave
    return runSave({ session, snapshot: get(), onSave }, false)
  },

  retrySave: async () => (lastOnSave ? get().saveNow(lastOnSave) : false),

  flushAutoSave: () => {
    const job = takePending()
    if (job) void runSave(job, true)
  },

  getRenderOverrides: () => {
    const state = get()
    return {
      sectionOrder: state.sectionOrder,
      visualSettings: state.visualSettings,
    }
  },
}))

async function runSave(job: SaveJob, retry: boolean): Promise<boolean> {
  const mine = ++job.session.seq
  // Statut affiché seulement s'il concerne encore la page ouverte et le
  // dernier enregistrement lancé.
  const current = () => job.session === session && mine === job.session.seq
  const show = (patch: Partial<EditorStore>) => { if (current()) useEditorStore.setState(patch) }

  const attempt = async () => {
    await job.onSave(buildJsonForDb(job.snapshot))
    show({ saveStatus: 'saved', lastSavedAt: new Date(), dirty: pending !== null })
  }

  show({ saveStatus: 'saving' })
  try {
    await attempt()
    return true
  } catch {
    if (retry) {
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS))
      // Un enregistrement plus récent a pris le relais : ne pas l'écraser.
      if (mine !== job.session.seq) return false
      try {
        await attempt()
        return true
      } catch { /* échec affiché ci-dessous */ }
    }
    show({ saveStatus: 'error', dirty: true })
    return false
  }
}

// ─── buildJsonForDb ─────────────────────────────────────────────────────────
// Assemble landingData + sectionData (mergé via path resolver) + _editor_state
// pour la persistance Supabase. Format rétrocompatible : ancien éditeur ignore
// `_editor_state`.
export function buildJsonForDb(state: {
  landingData: LandingPageData
  sectionData: SectionData
  sectionOrder: SectionInstance[]
  visualSettings: VisualSettings
  globalStyles: GlobalStyles
  templateId: string
  frozen?: boolean
}): object {
  // Merge sectionData dans landingData via nested paths (ex: "features.0.title")
  // Copie profonde : sans elle, les chemins imbriqués modifiaient landingData.
  const merged = structuredClone(state.landingData) as unknown as Record<string, unknown>
  const edited: string[] = []
  for (const sectionId of Object.keys(state.sectionData)) {
    const fields = state.sectionData[sectionId]
    for (const path of Object.keys(fields)) {
      setNestedValue(merged, path, fields[path])
      edited.push(path)
    }
  }
  // Données d'origine telles quelles : pas de gabarit ni d'ordre inventés.
  if (state.frozen) return merged
  fillEditedShapes(merged, edited)
  return {
    ...merged,
    _template_slug: state.templateId,
    _editor_state: {
      sectionOrder: state.sectionOrder,
      visualSettings: state.visualSettings,
      globalStyles: state.globalStyles,
    },
  }
}

// setNestedValue(obj, "features.0.title", value) → mute obj.features[0].title.
// Crée les objets/tableaux intermédiaires si nécessaire. Indices numériques
// reconnus automatiquement.
export function setNestedValue(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.')
  let cur: Record<string, unknown> | unknown[] = obj
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]
    const nextKey = parts[i + 1]
    const nextIsIndex = /^\d+$/.test(nextKey)
    const curObj = cur as Record<string, unknown>
    const idxKey = /^\d+$/.test(key) ? Number(key) : key
    const existing = Array.isArray(cur) ? cur[idxKey as number] : curObj[key]
    // Valeur simple là où un objet est attendu (ex. final_pitch) : remplacée.
    if (typeof existing !== 'object' || existing === null) {
      const created = nextIsIndex ? [] : {}
      if (Array.isArray(cur)) (cur as unknown[])[idxKey as number] = created
      else curObj[key] = created
      cur = created as Record<string, unknown> | unknown[]
    } else {
      cur = existing as Record<string, unknown> | unknown[]
    }
  }
  const lastKey = parts[parts.length - 1]
  if (Array.isArray(cur)) {
    cur[Number(lastKey)] = value
  } else {
    (cur as Record<string, unknown>)[lastKey] = value
  }
}

// getNestedValue(obj, "features.0.title") → lit la valeur ou undefined.
export function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split('.')
  let cur: unknown = obj
  for (const part of parts) {
    if (cur === undefined || cur === null) return undefined
    if (Array.isArray(cur)) cur = cur[Number(part)]
    else cur = (cur as Record<string, unknown>)[part]
  }
  return cur
}

// ─── Migration helpers ──────────────────────────────────────────────────────
// hydrateFromPage convertit un pages.json_content (legacy ou recent) en EditorState.
// Gere 2 cas :
// - Legacy (sans _editor_state) : genere sectionOrder depuis DEFAULT_ORDER
//   avec visible=true pour les sections ayant de la data dans LandingPageData
// - Recent (avec _editor_state) : preserve l'etat editeur complet

interface PageJsonContent extends LandingPageData {
  _template_slug?: string
  _editor_state?: {
    sectionOrder?: SectionInstance[]
    visualSettings?: VisualSettings
    globalStyles?: GlobalStyles
  }
  // Accent adaptatif d'etec-solo (couleur selon le produit détecté à la
  // génération, cf lib/templates/detect-product-type.ts suggestTemplateForProduct).
  // Source durable (sibling de _template_slug) tant qu'aucun _editor_state
  // n'existe encore — une fois un save passé par buildJsonForDb, l'accent vit
  // aussi dans _editor_state.globalStyles.accent (qui prend priorité ci-dessous).
  _solo_accent?: string
}

// Heuristique : la section est "remplie" si la data correspondante est presente.
// hero_badges et price ne comptent pas (ils restent dans le hero des templates).
// Exporté pour tests (C2 D4 fix trust_badges_payment).
export function hasDataForSection(data: LandingPageData, key: SectionKey): boolean {
  switch (key) {
    case 'social_proof_bar':      return !!data.social_proof
    case 'story':                 return !!data.story
    case 'target_audience':       return Array.isArray(data.target_audience) && data.target_audience.length > 0
    case 'features':              return Array.isArray(data.features) && data.features.length > 0
    case 'gallery':               return Array.isArray(data.images) && data.images.length >= 8
    case 'unique_mechanism':      return !!data.unique_mechanism
    case 'how_it_works':          return Array.isArray(data.how_it_works) && data.how_it_works.length > 0
    case 'before_after':          return Array.isArray(data.before_after) && data.before_after.length > 0
    case 'comparison':            return !!data.comparison
    case 'competitor_comparison': return !!data.competitor_comparison
    case 'testimonials':          return Array.isArray(data.testimonials) && data.testimonials.length > 0
    case 'press_mentions':        return Array.isArray(data.press_mentions) && data.press_mentions.length > 0
    case 'founder_note':          return !!data.founder_note
    case 'value_stack':           return !!data.value_stack
    case 'bonuses':               return Array.isArray(data.bonuses) && data.bonuses.length > 0
    case 'guarantee':             return !!data.guarantee
    case 'trust_badges_payment':  return Array.isArray(data.payment_methods) && data.payment_methods.length > 0
    case 'risk_reversal':         return Array.isArray(data.risk_reversal) && data.risk_reversal.length > 0
    case 'objections':            return Array.isArray(data.objections) && data.objections.length > 0
    case 'community_callout':     return !!data.community_callout
    case 'final_pitch':           return !!data.final_pitch
    default:                      return false
  }
}

export function hydrateFromPage(jsonContent: PageJsonContent, storedHtml?: string | null): EditorState {
  const templateId = jsonContent._template_slug || 'etec-blue'
  const editorState = jsonContent._editor_state
  // _solo_accent (top-level, durable) sert de fallback tant que
  // _editor_state.globalStyles.accent n'a pas encore été écrit par un save
  // passé par buildJsonForDb — une fois présent, ce dernier prend priorité.
  const soloAccentFallback = jsonContent._solo_accent ? { accent: jsonContent._solo_accent } : {}

  if (isFrozenPage({ html_content: storedHtml ?? null, json_content: jsonContent })) {
    return { templateId, landingData: jsonContent, sectionOrder: [], visualSettings: {}, globalStyles: {}, frozen: true }
  }

  // Page V3 : ses propres sections.
  if (isV3Style(templateId)) {
    return {
      templateId,
      landingData: jsonContent,
      sectionOrder: (v3Sections(jsonContent, storedHtml) ?? []) as SectionInstance[],
      visualSettings: {},
      globalStyles: {},
    }
  }

  // Page recente : preserve l'etat complet
  if (editorState?.sectionOrder) {
    return {
      templateId,
      landingData: jsonContent,
      sectionOrder: editorState.sectionOrder,
      visualSettings: editorState.visualSettings ?? {},
      globalStyles: { ...soloAccentFallback, ...(editorState.globalStyles ?? {}) },
    }
  }

  // Legacy : genere sectionOrder depuis DEFAULT_ORDER, visible si data presente
  return {
    templateId,
    landingData: jsonContent,
    sectionOrder: DEFAULT_ORDER.map(key => ({
      id: uuidv4(),
      key,
      visible: hasDataForSection(jsonContent, key),
    })),
    visualSettings: {},
    globalStyles: soloAccentFallback,
  }
}
