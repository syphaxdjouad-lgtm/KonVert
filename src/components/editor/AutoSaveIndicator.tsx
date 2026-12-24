'use client'

import { useEditorStore } from './store'

export function AutoSaveIndicator() {
  const saveStatus = useEditorStore(s => s.saveStatus)
  const lastSavedAt = useEditorStore(s => s.lastSavedAt)
  const dirty = useEditorStore(s => s.dirty)
  const retrySave = useEditorStore(s => s.retrySave)

  if (saveStatus === 'error') {
    return (
      <span role="alert" style={{ fontSize: '11px', color: '#C62828', display: 'flex', alignItems: 'center', gap: '6px' }}>
        Non enregistré — <button
          type="button"
          onClick={() => { void retrySave() }}
          style={{ background: 'transparent', border: 0, color: '#C62828', textDecoration: 'underline', cursor: 'pointer', fontSize: '11px', padding: 0 }}
        >
          réessayer
        </button>
      </span>
    )
  }

  let text = ''
  if (saveStatus === 'saving') text = 'Sauvegarde…'
  else if (dirty) text = 'Modifications en cours…'
  else if (saveStatus === 'saved') {
    const time = lastSavedAt?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) ?? ''
    text = `Sauvegardé à ${time}`
  }
  if (!text) return null
  return <span role="status" style={{ fontSize: '11px', color: text.startsWith('Sauvegardé') ? '#0F7A52' : '#6F6A63', whiteSpace: 'nowrap' }}>{text}</span>
}
