'use client'

import { IconX } from './Icons'

const TONES = {
  error:   { bg: '#FDECEA', border: '#F3B8B3', color: '#8E1B12' },
  warning: { bg: '#FFF7E6', border: '#F0D9A8', color: '#6B4A00' },
  success: { bg: '#EAF6EF', border: '#B9DEC8', color: '#0F5C3D' },
} as const

interface EditorBannerProps {
  tone: keyof typeof TONES
  children: React.ReactNode
  action?: { label: string; onClick: () => void }
  onClose?: () => void
}

/** Message affiché DANS l'éditeur plein écran : dehors, il était recouvert. */
export function EditorBanner({ tone, children, action, onClose }: EditorBannerProps) {
  const c = TONES[tone]
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 10,
        padding: '10px 14px', borderRadius: 10, fontSize: 13, lineHeight: 1.45,
        background: c.bg, border: `1px solid ${c.border}`, color: c.color,
        boxShadow: '0 4px 16px rgba(0,0,0,0.08)', pointerEvents: 'auto',
      }}
    >
      <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{children}</div>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          style={{ background: 'none', border: 0, padding: 0, color: 'inherit', fontWeight: 600, fontSize: 13, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }}
        >
          {action.label}
        </button>
      )}
      {onClose && (
        <button type="button" aria-label="Fermer le message" onClick={onClose} style={{ background: 'none', border: 0, padding: 2, color: 'inherit', cursor: 'pointer', display: 'flex', flexShrink: 0 }}>
          <IconX size={14} />
        </button>
      )}
    </div>
  )
}
