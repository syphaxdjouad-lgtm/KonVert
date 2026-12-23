'use client'

import { PRODUCT_PANEL_ID, useEditorStore } from './store'
import { SectionEditor } from './SectionEditor'
import { AutoSaveIndicator } from './AutoSaveIndicator'
import { ProductPanel } from './ProductPanel'
import type { ProductFieldId } from './editors/product'
import { SECTION_LABELS } from './section-labels'

export function PanelRight({ productFocus }: { productFocus?: ProductFieldId | null }) {
  const subPanelEditOpen = useEditorStore(s => s.subPanelEditOpen)
  const editingSectionId = useEditorStore(s => s.editingSectionId)
  const sectionOrder = useEditorStore(s => s.sectionOrder)
  const setSubPanelEditOpen = useEditorStore(s => s.setSubPanelEditOpen)

  const editingSection = editingSectionId
    ? sectionOrder.find(s => s.id === editingSectionId)
    : null

  const isProduct = editingSectionId === PRODUCT_PANEL_ID

  const sectionLabel = isProduct
    ? 'Produit'
    : editingSection
    ? (SECTION_LABELS[editingSection.key] ?? editingSection.key)
    : 'Section'

  return (
    <aside
      data-testid="panel-right"
      style={{
        position: 'fixed',
        top: '52px',
        right: 0,
        width: 'min(360px, 100vw)',
        height: 'calc(100vh - 52px)',
        background: '#FFFFFF',
        borderLeft: '1px solid #EAEAEA',
        boxShadow: '-4px 0 16px rgba(0,0,0,0.04)',
        transform: subPanelEditOpen ? 'translateX(0)' : 'translateX(100%)',
        // Fermé : hors écran ET hors de la navigation au clavier.
        visibility: subPanelEditOpen ? 'visible' : 'hidden',
        transition: `transform 280ms cubic-bezier(0.4, 0, 0.2, 1), visibility 0s linear ${subPanelEditOpen ? '0s' : '280ms'}`,
        display: 'flex',
        flexDirection: 'column',
        // Au-dessus de la liste des sections (300) : sur téléphone, les deux
        // panneaux se recouvrent et l'éditeur de section restait caché dessous.
        zIndex: 310,
      }}
    >
      {/* Header */}
      <header style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 16px',
        borderBottom: '1px solid #EAEAEA',
        flexShrink: 0,
      }}>
        <h2 style={{ fontSize: '14px', fontWeight: 600, margin: 0 }}>{sectionLabel}</h2>
        <button
          type="button"
          aria-label="Fermer le panel"
          onClick={() => setSubPanelEditOpen(false)}
          style={{
            background: 'transparent',
            border: 0,
            cursor: 'pointer',
            fontSize: '20px',
            lineHeight: 1,
            color: '#888',
            padding: '4px',
          }}
        >
          ×
        </button>
      </header>

      {/* Body scrollable */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {isProduct ? (
          subPanelEditOpen && <ProductPanel key={productFocus ?? 'product'} focus={productFocus} />
        ) : editingSection ? (
          <SectionEditor key={editingSection.id} sectionId={editingSection.id} sectionKey={editingSection.key} />
        ) : (
          <div style={{ padding: '16px', fontSize: '13px', color: '#888' }}>
            Sélectionnez une section pour l&apos;éditer.
          </div>
        )}
      </div>

      {/* Footer avec AutoSaveIndicator */}
      <footer style={{
        padding: '8px 16px',
        borderTop: '1px solid #EAEAEA',
        flexShrink: 0,
        minHeight: '32px',
        display: 'flex',
        alignItems: 'center',
      }}>
        <AutoSaveIndicator />
      </footer>
    </aside>
  )
}
