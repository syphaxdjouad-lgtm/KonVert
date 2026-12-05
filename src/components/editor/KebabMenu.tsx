'use client'

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { IconEdit, IconCopy, IconTrash } from './Icons'

// Labels i18n inline
const T = {
  fr: { edit: 'Éditer', duplicate: 'Dupliquer', delete: 'Supprimer' },
  en: { edit: 'Edit', duplicate: 'Duplicate', delete: 'Delete' },
  ar: { edit: 'تعديل', duplicate: 'نسخ', delete: 'حذف' },
  es: { edit: 'Editar', duplicate: 'Duplicar', delete: 'Eliminar' },
} as const
const lang = 'fr'
const t = T[lang]

const MENU_MIN_WIDTH = 188
const MENU_EST_HEIGHT = 120
const VIEWPORT_MARGIN = 8
// The menu is portaled to <body>, so it competes with the full-screen editor
// shell (EditorRoot, position fixed, zIndex 1000): stay above it, otherwise
// the menu opens hidden behind the editor.
export const MENU_Z_INDEX = 1100

const noopSubscribe = () => () => {}

type AnchorRect = { top: number; bottom: number; left: number; right: number }

/**
 * Computes a fixed position (viewport coords) for the menu, right-aligned on
 * the anchor, flipped above it when there is no room below and clamped so the
 * whole menu stays inside the viewport.
 */
export function computeMenuPosition(
  anchor: AnchorRect,
  viewport: { width: number; height: number },
  menu: { width: number; height: number } = { width: MENU_MIN_WIDTH, height: MENU_EST_HEIGHT },
): { top: number; left: number } {
  const maxLeft = viewport.width - menu.width - VIEWPORT_MARGIN
  const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.right - menu.width, maxLeft))
  const below = anchor.bottom + 4
  const fitsBelow = below + menu.height <= viewport.height - VIEWPORT_MARGIN
  const above = anchor.top - 4 - menu.height
  const top = fitsBelow || above < VIEWPORT_MARGIN ? below : above
  const maxTop = viewport.height - menu.height - VIEWPORT_MARGIN
  return { top: Math.max(VIEWPORT_MARGIN, Math.min(top, maxTop)), left }
}

export interface KebabMenuItem {
  key: string
  label: string
  icon?: React.ReactNode
  onSelect: () => void
  danger?: boolean
  /** Radio-like item (e.g. current device): rendered as menuitemradio. */
  checked?: boolean
  separatorBefore?: boolean
}

type KebabMenuBaseProps = {
  sectionLabel: string
  anchorRef: React.RefObject<HTMLButtonElement | null>
  isOpen: boolean
  onClose: () => void
}

// Either the historical section actions (Edit / Duplicate / Delete) or a free
// list of items — the editor topbar reuses the menu for its overflow actions.
type KebabMenuProps = KebabMenuBaseProps & (
  | { items: KebabMenuItem[] }
  | { items?: undefined; onEdit: () => void; onDuplicate: () => void; onDelete: () => void }
)

function sectionItems(props: { onEdit: () => void; onDuplicate: () => void; onDelete: () => void }): KebabMenuItem[] {
  return [
    { key: 'edit', label: t.edit, icon: <IconEdit size={14} />, onSelect: props.onEdit },
    { key: 'duplicate', label: t.duplicate, icon: <IconCopy size={14} />, onSelect: props.onDuplicate },
    { key: 'delete', label: t.delete, icon: <IconTrash size={14} />, onSelect: props.onDelete, danger: true, separatorBefore: true },
  ]
}

export default function KebabMenu(props: KebabMenuProps) {
  const { sectionLabel, anchorRef, isOpen, onClose } = props
  const items = props.items ?? sectionItems(props)
  const menuRef = useRef<HTMLDivElement>(null)

  // Close on ESC
  useEffect(() => {
    if (!isOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown, { capture: true })
    return () => document.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [isOpen, onClose])

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return
    function onClickOutside(e: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        anchorRef.current &&
        !anchorRef.current.contains(e.target as Node)
      ) {
        onClose()
      }
    }
    // Use mousedown so it fires before click events
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [isOpen, onClose, anchorRef])

  // Position menu relative to anchor button. Lire anchorRef.current pendant
  // le render (comme le faisait l'ancienne getMenuStyle() appelée inline
  // dans le JSX) n'est pas fiable — le ref appartient à un autre composant
  // et React ne garantit pas sa valeur à jour avant le commit. On la lit
  // dans un useLayoutEffect (avant paint, pas de flash) et on stocke le
  // résultat en state.
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({ display: 'none' })

  useLayoutEffect(() => {
    function computeMenuStyle() {
      if (!isOpen || !anchorRef.current) {
        setMenuStyle({ display: 'none' })
        return
      }
      const rect = anchorRef.current.getBoundingClientRect()
      const measured = menuRef.current?.getBoundingClientRect()
      const menu = {
        width: Math.max(MENU_MIN_WIDTH, measured?.width ?? 0),
        height: measured && measured.height > 0 ? measured.height : MENU_EST_HEIGHT,
      }
      const { top, left } = computeMenuPosition(
        rect,
        { width: window.innerWidth, height: window.innerHeight },
        menu,
      )
      setMenuStyle({ position: 'fixed', top, left, minWidth: MENU_MIN_WIDTH })
    }
    computeMenuStyle()
    if (!isOpen) return
    window.addEventListener('resize', computeMenuStyle)
    window.addEventListener('scroll', computeMenuStyle, true)
    return () => {
      window.removeEventListener('resize', computeMenuStyle)
      window.removeEventListener('scroll', computeMenuStyle, true)
    }
  }, [isOpen, anchorRef])

  // The menu is position:fixed, but the sortable row ancestors carry a CSS
  // transform, which turns them into the containing block for fixed elements
  // and threw the menu ~1000px off-screen. Portal it to <body> so viewport
  // coordinates are really viewport coordinates.
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false)
  if (!isClient) return null

  return createPortal(
    <>
      {/* Invisible overlay to catch outside clicks (before the menu, z below) */}
      {isOpen && (
        <div
          aria-hidden="true"
          style={{ position: 'fixed', inset: 0, zIndex: MENU_Z_INDEX - 1 }}
          onMouseDown={onClose}
        />
      )}
      <div
        ref={menuRef}
        role="menu"
        aria-label={`Menu ${sectionLabel}`}
        style={{
          ...menuStyle,
          background: '#FFFFFF',
          border: '1px solid #EDE8DF',
          borderRadius: 8,
          boxShadow: '0 8px 32px rgba(0,0,0,0.10), 0 2px 8px rgba(0,0,0,0.06)',
          zIndex: MENU_Z_INDEX,
          padding: '4px 0',
          opacity: isOpen ? 1 : 0,
          transform: isOpen ? 'scale(1) translateY(0)' : 'scale(0.96) translateY(-4px)',
          transformOrigin: 'top right',
          transition: 'opacity 140ms ease, transform 140ms ease',
          pointerEvents: isOpen ? 'all' : 'none',
        }}
      >
        {items.map(item => (
          <div key={item.key}>
            {item.separatorBefore && (
              <div style={{ height: 1, background: '#EDE8DF', margin: '4px 0' }} role="separator" />
            )}
            <button
              role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.checked}
              onClick={() => { item.onSelect(); onClose() }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                width: '100%',
                height: 34,
                padding: '0 14px',
                fontSize: 13,
                fontWeight: item.checked ? 600 : 400,
                color: item.danger ? '#D9534F' : '#2D2D2D',
                background: 'none',
                border: 'none',
                textAlign: 'left',
                cursor: 'pointer',
                fontFamily: 'inherit',
                transition: 'background 100ms ease, color 100ms ease',
              }}
              onMouseEnter={e => { e.currentTarget.style.background = item.danger ? '#FEF2F2' : '#FAFAF7' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'none' }}
            >
              {item.icon}
              {item.label}
            </button>
          </div>
        ))}
      </div>
    </>,
    document.body,
  )
}
