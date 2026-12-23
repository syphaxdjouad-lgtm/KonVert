'use client'

import { useEffect, useCallback, useRef, useState } from 'react'
import { useEditorStore, hydrateFromPage, buildJsonForDb } from './store'
import type { SaveJson } from './store'
// Import statique : PreviewIframe embarque déjà les gabarits dans ce bundle.
import { rerenderPage } from '@/lib/pages/render-stored-page'
import type { SaleFields } from '@/lib/pages/save-page'
import { unsureButtonsMessage } from '@/lib/pages/buy-link'
import { renderPageForExport, type ExportBlockCode } from '@/lib/pages/export-page'
import Fab from './Fab'
import Panel from './Panel'
import { PanelRight } from './PanelRight'
import { FROZEN_NOTICE } from './ProductPanel'
import PreviewIframe from './PreviewIframe'
import { decodeHtmlEntities } from '@/lib/utils/html'
import DeviceSwitcher, { DEVICES } from './DeviceSwitcher'
import KebabMenu from './KebabMenu'
import { AutoSaveIndicator } from './AutoSaveIndicator'
import { EditorBanner } from './EditorBanner'
import { IconArrowLeft, IconSave, IconCheckCircle, IconKebab, IconEdit, IconSend, IconPlus } from './Icons'
import type { ProductFocus } from './editors/product'
import type { LandingPageData, Store } from '@/types'
import type { SectionInstance, VisualSettings, GlobalStyles } from '@/types/editor'

// Labels i18n inline
const T = {
  fr: { back: 'Retour', save: 'Sauvegarder', saved: 'Sauvegardé', saving: '...', editor: 'Konvert', more: 'Plus d’actions', preview: 'Aperçu', product: 'Produit', publish: 'Publier', publishing: 'Publication…', connect: 'Connecter une boutique', pageTitle: 'Titre de la page', retry: 'Réessayer', complete: 'Compléter' },
  en: { back: 'Back', save: 'Save', saved: 'Saved', saving: '...', editor: 'Konvert', more: 'More actions', preview: 'Preview', product: 'Product', publish: 'Publish', publishing: 'Publishing…', connect: 'Connect a store', pageTitle: 'Page title', retry: 'Retry', complete: 'Complete' },
  ar: { back: 'رجوع', save: 'حفظ', saved: 'تم الحفظ', saving: '...', editor: 'Konvert', more: 'المزيد', preview: 'معاينة', product: 'المنتج', publish: 'نشر', publishing: '...', connect: 'ربط متجر', pageTitle: 'عنوان الصفحة', retry: 'إعادة المحاولة', complete: 'إكمال' },
  es: { back: 'Volver', save: 'Guardar', saved: 'Guardado', saving: '...', editor: 'Konvert', more: 'Más acciones', preview: 'Vista', product: 'Producto', publish: 'Publicar', publishing: 'Publicando…', connect: 'Conectar una tienda', pageTitle: 'Título de la página', retry: 'Reintentar', complete: 'Completar' },
} as const
const lang = 'fr'
const t = T[lang]

const TOPBAR_H = 52

const TOPBAR_BTN: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6, height: 34, borderRadius: 8,
  fontSize: 13, fontWeight: 500, fontFamily: 'inherit', whiteSpace: 'nowrap', flexShrink: 0, cursor: 'pointer',
}

const PLATFORM_NAMES: Record<Store['platform'], string> = { shopify: 'Shopify', woocommerce: 'WooCommerce', youcan: 'YouCan' }

interface Props {
  jsonContent?: LandingPageData & {
    _template_slug?: string
    _editor_state?: unknown
    // Accent adaptatif d'etec-solo (couleur selon le produit détecté), lu
    // par hydrateFromPage tant qu'aucun _editor_state.globalStyles n'existe
    // encore (page fraîchement générée). Cf store.ts + lib/templates/etec-solo.ts.
    _solo_accent?: string
  }
  defaultTemplateId?: string
  // HTML stocké de la page, brut : gardé à l'identique si la page est figée
  // (cf isFrozenPage), et donne l'ordre des sections d'une page V3.
  staticHtml?: string
  // `options.redirect` distingue l'origine de l'appel : bouton Sauvegarder
  // (redirect: true, comportement historique) vs auto-save silencieux
  // (redirect: false — un auto-save ne doit JAMAIS faire naviguer l'user).
  onSave?: (html: string, jsonForDb: object, options?: { redirect: boolean }) => Promise<void>
  /** Enregistre les réglages de vente seuls, sans toucher au contenu. */
  onSaveSale?: (fields: SaleFields, options: { redirect: boolean }) => Promise<void>
  saving?: boolean
  // Titre de la page (nom dans la boutique et dans « Mes pages »).
  title?: string
  onTitleChange?: (title: string) => void
  // Publication : l'éditeur enregistre d'abord, puis appelle onPublish.
  stores?: Pick<Store, 'id' | 'name' | 'platform'>[]
  onPublish?: (storeId: string) => Promise<void>
  publishing?: boolean
  publishError?: string | null
  onDismissPublishError?: () => void
  publishSuccess?: { name: string; url?: string } | null
  onDismissPublishSuccess?: () => void
  /** Page générée qui n'existe pas encore en base. */
  unsaved?: boolean
  /** Détail du dernier échec d'enregistrement. */
  error?: string | null
  warning?: string | null
  onDismissWarning?: () => void
  /** Ouvre le panneau Produit sur ce champ (lien depuis « Mes pages »). */
  initialFocus?: ProductFocus | null
}

const FOCUS_BY_CODE: Partial<Record<ExportBlockCode, ProductFocus>> = {
  PRICE_MISSING: 'price',
  BUY_URL_MISSING: 'buy_url',
  BUY_BUTTON_CHOICE: 'buy_buttons',
}

/** Contenu de la page (titre compris) d'un côté, réglages de vente de l'autre. */
function splitSale(json: object, title: string | undefined): { content: string; sale: SaleFields } {
  const { buy_url, buy_buttons, ...content } = json as SaleFields
  return { content: JSON.stringify([title, content]), sale: { buy_url: buy_url ?? '', ...(buy_buttons ? { buy_buttons } : {}) } }
}

/** Réglages changés ici : les autres gardent leur valeur en base, peut-être plus récente. */
function changedSale(next: SaleFields, saved: SaleFields): SaleFields {
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(saved[key as keyof SaleFields])))
}

export default function EditorRoot({
  jsonContent, defaultTemplateId = 'etec-blue', staticHtml, onSave, onSaveSale, saving,
  title, onTitleChange, stores = [], onPublish, publishing, publishError, onDismissPublishError,
  publishSuccess, onDismissPublishSuccess, unsaved = false, error, warning, onDismissWarning, initialFocus = null,
}: Props) {
  const hydrate = useEditorStore(s => s.hydrate)
  const setStaticHtml = useEditorStore(s => s.setStaticHtml)
  const templateId = useEditorStore(s => s.templateId)
  const landingData = useEditorStore(s => s.landingData)
  const sectionOrder = useEditorStore(s => s.sectionOrder)
  const visualSettings = useEditorStore(s => s.visualSettings)
  const globalStyles = useEditorStore(s => s.globalStyles)
  const frozen = useEditorStore(s => s.frozen)
  const storeStaticHtml = useEditorStore(s => s.staticHtml)
  const panelOpen = useEditorStore(s => s.panelOpen)
  const setPanelOpen = useEditorStore(s => s.setPanelOpen)
  // C2 — auto-save trigger
  const sectionData = useEditorStore(s => s.sectionData)
  const scheduleAutoSave = useEditorStore(s => s.scheduleAutoSave)
  const saveNow = useEditorStore(s => s.saveNow)
  const flushAutoSave = useEditorStore(s => s.flushAutoSave)
  const saveStatus = useEditorStore(s => s.saveStatus)
  const openProductPanel = useEditorStore(s => s.openProductPanel)
  const device = useEditorStore(s => s.device)
  const setDevice = useEditorStore(s => s.setDevice)

  // Below the `sm` breakpoint (phones, 360-430 px) the device switcher no
  // longer fits next to "Sauvegarder": it moves into this overflow menu so the
  // save button always stays on screen (QA bug B6).
  const [moreOpen, setMoreOpen] = useState(false)
  const moreBtnRef = useRef<HTMLButtonElement>(null)
  const closeMore = useCallback(() => setMoreOpen(false), [])
  const [publishOpen, setPublishOpen] = useState(false)
  const publishLockRef = useRef(false)
  const [sending, setSending] = useState(false)
  const publishBusy = publishing || sending
  const publishBtnRef = useRef<HTMLButtonElement>(null)
  const closePublish = useCallback(() => setPublishOpen(false), [])
  // Champ à compléter avant de publier (prix ou lien d'achat manquant).
  const [blocked, setBlocked] = useState<{ code: ExportBlockCode; message: string } | null>(null)
  const [frozenSeen, setFrozenSeen] = useState(false)
  const [productFocus, setProductFocus] = useState<ProductFocus | null>(initialFocus)

  function openProduct(focus: ProductFocus | null) {
    setProductFocus(focus)
    openProductPanel()
  }

  // Dernière version enregistrée, réglages de vente à part.
  const savedRef = useRef<ReturnType<typeof splitSale> | null>(null)

  // Armé à la fin de l'effet d'hydratation ci-dessous, consommé par le run
  // suivant de l'effet auto-save (cf commentaire détaillé plus bas).
  const hydrationEchoSkipRef = useRef(false)

  // Hydrate on mount only
  useEffect(() => {
    if (jsonContent || staticHtml) {
      const state = hydrateFromPage((jsonContent ?? {}) as LandingPageData & {
        _template_slug?: string
        _editor_state?: {
          sectionOrder?: SectionInstance[]
          visualSettings?: VisualSettings
          globalStyles?: GlobalStyles
        }
      }, staticHtml)
      hydrate(state)
    } else {
      hydrate({
        templateId: defaultTemplateId,
        landingData: {
          headline: '', subtitle: '', benefits: [], faq: [],
          cta: '', urgency: '', product_name: '',
        },
        sectionOrder: [],
        visualSettings: {},
        globalStyles: {},
      })
    }
    savedRef.current = splitSale(buildJsonForDb(useEditorStore.getState()), title)
    // hydrate() ci-dessus va faire muter sectionData/visualSettings dans un
    // prochain render — ignorer ce changement dans l'effet auto-save.
    hydrationEchoSkipRef.current = true
    if (initialFocus) openProductPanel()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync staticHtml prop → store (re-runs si prop change après autosave)
  useEffect(() => {
    if (staticHtml) setStaticHtml(staticHtml)
  }, [staticHtml, setStaticHtml])

  // C2 — auto-save 3s après dernier changement sectionData, visualSettings ou sectionOrder.
  //
  // Bug prod (fix/editor-autosave-ejects-on-open) : hydrater une page
  // existante appelle hydrate(state) dans l'effet ci-dessus, ce qui remplace
  // sectionData/visualSettings par de NOUVELLES références (même si le
  // contenu est identique). Ça relance CET effet une 2e fois — après que le
  // garde "1er run" ait déjà été consommé par le run de montage — et arme
  // un auto-save fantôme qui persiste puis (avant le fix savePage) éjectait
  // l'user vers /dashboard/pages avant qu'il ait pu éditer quoi que ce soit.
  //
  // Deux gardes indépendants, chacun consommé une seule fois, pour un total
  // déterministe (pas un compteur de runs) :
  // - initialMountSkipRef : le tout premier run de cet effet a toujours lieu
  //   avec les valeurs pré-hydratation du store → toujours ignoré.
  // - hydrationEchoSkipRef : armé de façon synchrone au moment exact où
  //   hydrate() est appelé (fin de l'effet d'hydratation ci-dessus).
  //   Consommé par le run SUIVANT de cet effet, quel qu'il soit — le
  //   setState déclenché par hydrate() arrive dans son propre render/commit,
  //   après le run de montage.
  const initialMountSkipRef = useRef(true)
  useEffect(() => {
    if (initialMountSkipRef.current) {
      initialMountSkipRef.current = false
      return
    }
    if (hydrationEchoSkipRef.current) {
      hydrationEchoSkipRef.current = false
      return
    }
    if (!onSave) return
    // Rien de changé depuis l'ouverture : ne pas annoncer un enregistrement.
    const now = useEditorStore.getState()
    if (!now.dirty && JSON.stringify(splitSale(buildJsonForDb(now), title)) === JSON.stringify(savedRef.current)) return
    scheduleAutoSave('', saveWith({ redirect: false }))
  // sectionOrder aussi : masquer/afficher, réordonner, dupliquer ou supprimer
  // une section ne touche que sectionOrder, et ne déclenchait pas l'auto-save.
  // title : le titre de la page s'enregistre comme le reste.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionData, visualSettings, sectionOrder, title])

  // Quitter l'éditeur (navigation, onglet masqué ou fermé) n'attend pas les 3 s
  // de l'auto-save ; à la fermeture, le navigateur demande confirmation.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushAutoSave() }
    const onUnload = (e: BeforeUnloadEvent) => {
      const s = useEditorStore.getState()
      if (!s.dirty && s.saveStatus !== 'saving') return
      flushAutoSave()
      e.preventDefault()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
      flushAutoSave()
    }
  }, [flushAutoSave])

  /** Enregistreur lié à CETTE page (onSave du rendu courant). */
  function saveWith(options: { redirect: boolean }): SaveJson {
    return async (jsonForDb) => {
      if (!onSave) return
      const next = splitSale(jsonForDb, title)
      // Contenu inchangé : la page enregistrée n'est pas réécrite.
      if (onSaveSale && !unsaved && next.content === savedRef.current?.content) {
        const sale = changedSale(next.sale, savedRef.current.sale)
        if (Object.keys(sale).length > 0 || options.redirect) await onSaveSale(sale, options)
      } else {
        await onSave(htmlFor(jsonForDb), jsonForDb, options)
      }
      savedRef.current = next
    }
  }

  // HTML stocké d'une page figée, sinon null : la page se recalcule.
  const keptHtml = frozen ? storeStaticHtml || staticHtml || null : null

  // HTML = rendu du JSON enregistré (textes modifiés inclus), même chemin que
  // l'export et la publication. Un rendu impossible lève : rien n'est écrit.
  function htmlFor(jsonForDb: object): string {
    return keptHtml ?? rerenderPage({ html_content: null, json_content: jsonForDb })
  }

  async function handleSave() {
    if (!onSave) return
    // redirect:true — save manuel via le bouton, comportement historique conservé.
    await saveNow(saveWith({ redirect: true }))
  }

  async function handleBack() {
    if (onSave && (unsaved || useEditorStore.getState().dirty)) {
      const saved = await saveNow(saveWith({ redirect: false }))
      if (!saved && !window.confirm('Tes dernières modifications ne sont pas enregistrées. Quitter quand même ?')) return
    }
    window.history.back()
  }

  // Verrou posé au clic : `publishing` n'arrive qu'après l'enregistrement, et un
  // second clic pendant celui-ci publiait la page deux fois.
  async function handlePublish(storeId: string) {
    if (!onPublish || publishing || publishLockRef.current) return
    publishLockRef.current = true
    setSending(true)
    try {
      await publishPage(storeId, onPublish)
    } finally {
      publishLockRef.current = false
      setSending(false)
    }
  }

  async function publishPage(storeId: string, publish: NonNullable<Props['onPublish']>) {
    setBlocked(null)
    setPanelOpen(false) // sur téléphone, un panneau ouvert cacherait le résultat
    // Prix ou lien manquant : le dire ici, avec le champ à remplir, plutôt
    // qu'après un aller-retour serveur.
    const json = buildJsonForDb({ templateId, landingData, sectionData, sectionOrder, visualSettings, globalStyles, frozen })
    const check = renderPageForExport({ html_content: keptHtml, json_content: json })
    if (!check.ok) {
      setBlocked({ code: check.code, message: check.message })
      return
    }
    if (check.unsure.length > 0) {
      setBlocked({ code: 'BUY_BUTTON_CHOICE', message: `${unsureButtonsMessage(check.unsure)} Vérifie la liste, puis publie.` })
      return
    }
    // La boutique reçoit la page enregistrée : sans succès ici, elle recevrait
    // l'ancienne version.
    if (!(await saveNow(saveWith({ redirect: false })))) return
    await publish(storeId)
  }

  // Close panel when clicking outside (on preview area) — handled via postMessage
  // KVT_SECTION_DESELECTED doesn't close panel (user may want panel open).
  // Explicit close = ESC or X button in Panel.

  // Laptop: when panel is open, shift FAB position via CSS (done via inline style
  // on FAB component based on panelOpen state + media query in globals).
  // We expose panelOpen as data-attribute on the app shell for CSS targeting.

  const onClickPreviewBackground = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    // Only close if clicking directly on the preview background (not the iframe content)
    if (e.target === e.currentTarget) {
      setPanelOpen(false)
    }
  }, [setPanelOpen])

  return (
    <div
      data-panel-open={panelOpen ? 'true' : 'false'}
      style={{
        // Plein écran par-dessus la chrome dashboard — sans ça, ce conteneur
        // reste dans le flux SOUS le header sticky (z-10) et la bottom nav
        // mobile (z-40) de (dashboard)/layout.tsx, ce qui empile 2 barres en
        // haut et fait déborder l'éditeur. zIndex 1000 > tout ce que pose la
        // chrome dashboard (max observé : 40).
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        background: '#FAFAF7',
        fontFamily: 'Inter, -apple-system, sans-serif',
        WebkitFontSmoothing: 'antialiased',
        overflow: 'hidden',
      }}
    >
      {/* ── TOPBAR ─────────────────────────────────────────── */}
      <header
        className="px-3 sm:px-5"
        style={{
          height: TOPBAR_H,
          background: '#FFFFFF',
          borderBottom: '1px solid #EDE8DF',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexShrink: 0,
          zIndex: 400,
          position: 'relative',
        }}
      >
        {/* Left: back + product name */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '1 1 0' }}>
          <button
            aria-label={t.back}
            onClick={() => { void handleBack() }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              color: '#8B8680',
              fontSize: 13,
              fontWeight: 400,
              padding: '6px 8px',
              borderRadius: 6,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              transition: 'color 150ms ease, background 150ms ease',
            }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = '#2D2D2D'; (e.currentTarget as HTMLElement).style.background = '#FAFAF7' }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = '#8B8680'; (e.currentTarget as HTMLElement).style.background = 'none' }}
          >
            <IconArrowLeft size={14} />
            <span className="hidden sm:inline">{t.back}</span>
          </button>

          <div className="hidden sm:block" style={{ width: 1, height: 18, background: '#EDE8DF' }} aria-hidden="true" />

          {onTitleChange ? (
            <input
              type="text"
              aria-label={t.pageTitle}
              title={t.pageTitle}
              value={title ?? ''}
              onChange={e => onTitleChange(e.target.value)}
              placeholder={t.pageTitle}
              style={{
                fontFamily: '\'Playfair Display\', Georgia, serif',
                fontSize: 16,
                fontStyle: 'italic',
                color: '#2D2D2D',
                width: '100%',
                maxWidth: 240,
                minWidth: 0,
                padding: '4px 6px',
                background: 'none',
                border: '1px solid transparent',
                borderRadius: 6,
                textOverflow: 'ellipsis',
              }}
              onFocus={e => { e.currentTarget.style.borderColor = '#A8B5A0' }}
              onBlur={e => { e.currentTarget.style.borderColor = 'transparent' }}
            />
          ) : <span
            style={{
              fontFamily: '\'Playfair Display\', Georgia, serif',
              fontSize: 16,
              fontStyle: 'italic',
              fontWeight: 400,
              color: '#2D2D2D',
              maxWidth: 200,
              minWidth: 0,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {decodeHtmlEntities(landingData.product_name || '') || t.editor}
          </span>}
        </div>

        {/* Center: device switcher (sm and up — in the overflow menu below) */}
        <div className="hidden sm:block">
          <DeviceSwitcher />
        </div>

        {/* Right: overflow menu (phones only) + save button (always visible) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <button
            ref={moreBtnRef}
            type="button"
            className="flex sm:hidden"
            aria-label={t.more}
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen(o => !o)}
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              width: 34,
              height: 34,
              borderRadius: 8,
              color: '#2D2D2D',
              background: 'none',
              border: '1px solid #DDD8CF',
              cursor: 'pointer',
            }}
          >
            <IconKebab size={16} />
          </button>
          <KebabMenu
            sectionLabel={t.more}
            anchorRef={moreBtnRef}
            isOpen={moreOpen}
            onClose={closeMore}
            items={DEVICES.map(({ key, label, Icon }) => ({
              key,
              label: `${t.preview} ${label.toLowerCase()}`,
              icon: <Icon size={14} />,
              checked: device === key,
              onSelect: () => setDevice(key),
            }))}
          />
          <span className="hidden lg:inline"><AutoSaveIndicator /></span>
          <button
            type="button"
            onClick={() => openProduct(null)}
            className="px-2 sm:px-3"
            style={{ ...TOPBAR_BTN, color: '#2D2D2D', background: 'none', border: '1px solid #DDD8CF' }}
          >
            <span className="hidden sm:inline-flex"><IconEdit size={14} /></span>{t.product}
          </button>
          {onSave && (
            <button
              onClick={handleSave}
              aria-label={t.save}
              className="px-2 sm:px-3"
              disabled={saving}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                fontWeight: 500,
                color: saving ? '#A8B5A0' : '#2D2D2D',
                border: `1px solid ${saving ? '#A8B5A0' : '#DDD8CF'}`,
                height: 34,
                borderRadius: 8,
                background: 'none',
                cursor: saving ? 'not-allowed' : 'pointer',
                fontFamily: 'inherit',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                transition: 'background 150ms ease, border-color 150ms ease',
                opacity: saving ? 0.7 : 1,
              }}
              onMouseEnter={e => { if (!saving) { (e.currentTarget as HTMLButtonElement).style.background = '#F5F1EB'; (e.currentTarget as HTMLButtonElement).style.borderColor = '#A8B5A0' } }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'none'; (e.currentTarget as HTMLButtonElement).style.borderColor = '#DDD8CF' }}
            >
              {saving
                ? <><IconCheckCircle size={14} /><span className="hidden sm:inline">{t.saving}</span></>
                : <><IconSave size={14} /><span className="hidden sm:inline">{t.save}</span></>
              }
            </button>
          )}
          {onPublish && (
            <>
              <button
                ref={publishBtnRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={publishOpen}
                disabled={publishBusy}
                onClick={() => setPublishOpen(o => !o)}
                className="px-2 sm:px-3"
                style={{ ...TOPBAR_BTN, color: '#FFFFFF', background: '#2D2D2D', border: '1px solid #2D2D2D', opacity: publishBusy ? 0.7 : 1, cursor: publishBusy ? 'wait' : 'pointer' }}
              >
                <span className="hidden sm:inline-flex"><IconSend size={14} /></span>
                {publishBusy ? t.publishing : t.publish}
              </button>
              {publishOpen && (
                <KebabMenu
                  sectionLabel={t.publish}
                  anchorRef={publishBtnRef}
                  isOpen
                  onClose={closePublish}
                  items={[
                    ...stores.map(store => ({
                      key: store.id,
                      label: `${store.name} (${PLATFORM_NAMES[store.platform]})`,
                      icon: <IconSend size={14} />,
                      onSelect: () => { void handlePublish(store.id) },
                    })),
                    {
                      key: '_connect',
                      label: t.connect,
                      icon: <IconPlus size={14} />,
                      separatorBefore: stores.length > 0,
                      onSelect: () => { window.location.assign('/dashboard/stores') },
                    },
                  ]}
                />
              )}
            </>
          )}
        </div>
      </header>

      {/* ── WORKSPACE ────────────────────────────────────────── */}
      <div
        style={{
          flex: 1,
          position: 'relative',
          overflow: 'hidden',
          background: '#F0EDE8',
        }}
      >
        {/* Messages : au-dessus de l'aperçu, sous les panneaux (dont ils
            recouvriraient la croix sur téléphone) */}
        <div
          style={{
            position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 250,
            width: 'min(560px, calc(100vw - 20px))', display: 'flex', flexDirection: 'column', gap: 8, pointerEvents: 'none',
          }}
        >
          {(saveStatus === 'error' || error) && (
            <EditorBanner tone="error" action={{ label: t.retry, onClick: () => { void saveNow(saveWith({ redirect: false })) } }}>
              {error || 'Tes modifications ne sont pas enregistrées. Vérifie ta connexion, puis réessaie.'}
            </EditorBanner>
          )}
          {blocked && (
            <EditorBanner
              tone="error"
              action={blocked.code === 'BUY_BUTTON_MISSING' ? undefined : { label: t.complete, onClick: () => { openProduct(FOCUS_BY_CODE[blocked.code] ?? null); setBlocked(null) } }}
              onClose={() => setBlocked(null)}
            >
              {blocked.message}
            </EditorBanner>
          )}
          {publishError && <EditorBanner tone="error" onClose={onDismissPublishError}>{publishError}</EditorBanner>}
          {publishSuccess && (
            <EditorBanner tone="success" onClose={onDismissPublishSuccess}>
              <strong>Publié sur {publishSuccess.name}.</strong>{' '}
              {publishSuccess.url
                ? <a href={publishSuccess.url} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>Voir la page publiée</a>
                : 'Disponible dans l’administration de ta boutique.'}
            </EditorBanner>
          )}
          {frozen && !frozenSeen && <EditorBanner tone="warning" onClose={() => setFrozenSeen(true)}>{FROZEN_NOTICE}</EditorBanner>}
          {warning && <EditorBanner tone="warning" onClose={onDismissWarning}>{warning}</EditorBanner>}
        </div>

        {/* Statut d'enregistrement : dans la barre dès lg, ici en dessous */}
        <div
          className="lg:hidden"
          style={{ position: 'absolute', bottom: 10, left: 10, zIndex: 90, background: '#FFFFFF', borderRadius: 8, padding: '0 8px', boxShadow: '0 1px 6px rgba(0,0,0,0.08)' }}
        >
          <AutoSaveIndicator />
        </div>

        {/* Preview (full-bleed, behind panel overlay) */}
        <div
          style={{ width: '100%', height: '100%' }}
          onClick={onClickPreviewBackground}
        >
          <PreviewIframe />
        </div>

        {/* FAB — fixed, vertically centered */}
        <Fab />

        {/* Panel slide-in — overlay on preview */}
        <Panel />

        {/* C2 PanelRight — slide from right pour éditer la section sélectionnée */}
        <PanelRight productFocus={productFocus} />
      </div>
    </div>
  )
}
