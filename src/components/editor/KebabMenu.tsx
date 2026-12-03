'use client'

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { IconEdit, IconCopy, IconTrash } from './Icons'

// Labels i18n inline
const T = {
  fr: { edit: 'Editer', duplicate: 'Dupliquer', delete: 'Supprimer' },
  en: { edit: 'Edit', duplicate: 'Duplicate', delete: 'Delete' },
  ar: { edit: 'تعديل', duplicate: 'نسخ', delete: 'حذف' },
  es: { edit: 'Editar', duplicate: 'Duplicar', delete: 'Eliminar' },
} as const
const lang = 'fr'
const t = T[lang]

const MENU_MIN_WIDTH = 188
const MENU_EST_HEIGHT = 120
const VIEWPORT_MARGIN = 8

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

interface KebabMenuProps {
  sectionLabel: string
  anchorRef: React.RefObject<HTMLButtonElement | null>
  isOpen: boolean
  onClose: () => void
  onEdit: () => void
  onDuplicate: () => void
  onDelete: () => void
}

export default function KebabMenu({
  sectionLabel,
  anchorRef,
  isOpen,
  onClose,
  onEdit,
  onDuplicate,
  onDelete,
}: KebabMenuProps) {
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
          style={{ position: 'fixed', inset: 0, zIndex: 599 }}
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
          zIndex: 600,
          padding: '4px 0',
          opacity: isOpen ? 1 : 0,
          transform: isOpen ? 'scale(1) translateY(0)' : 'scale(0.96) translateY(-4px)',
          transformOrigin: 'top right',
          transition: 'opacity 140ms ease, transform 140ms ease',
          pointerEvents: isOpen ? 'all' : 'none',
        }}
      >
        <button
          role="menuitem"
          onClick={() => { onEdit(); onClose() }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            width: '100%',
            height: 34,
            padding: '0 14px',
            fontSize: 13,
            fontWeight: 400,
            color: '#2D2D2D',
            background: 'none',
            border: 'none',
            textAlign: 'left',
            cursor: 'pointer',
            fontFamily: 'inherit',
            transition: 'background 100ms ease',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#FAFAF7')}
          onMouseLeave={e => (e.currentTarget.style.background = 'none')}
        >
          <IconEdit size={14} />
          {t.edit}
        </button>

        <button
          role="menuitem"
          onClick={() => { onDuplicate(); onClose() }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            width: '100%',
            height: 34,
            padding: '0 14px',
            fontSize: 13,
            fontWeight: 400,
            color: '#2D2D2D',
            background: 'none',
            border: 'none',
            textAlign: 'left',
            cursor: 'pointer',
            fontFamily: 'inherit',
            transition: 'background 100ms ease',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#FAFAF7')}
          onMouseLeave={e => (e.currentTarget.style.background = 'none')}
        >
          <IconCopy size={14} />
          {t.duplicate}
        </button>

        {/* Separator */}
        <div style={{ height: 1, background: '#EDE8DF', margin: '4px 0' }} role="separator" />

        <button
          role="menuitem"
          onClick={() => { onDelete(); onClose() }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            width: '100%',
            height: 34,
            padding: '0 14px',
            fontSize: 13,
            fontWeight: 400,
            color: '#D9534F',
            background: 'none',
            border: 'none',
            textAlign: 'left',
            cursor: 'pointer',
            fontFamily: 'inherit',
            transition: 'background 100ms ease, color 100ms ease',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = '#FEF2F2' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'none' }}
        >
          <IconTrash size={14} />
          {t.delete}
        </button>
      </div>
    </>,
    document.body,
  )
}
