'use client'

import { decodeHtmlEntities } from '@/lib/utils/html'
import { escapeHtmlText } from '@/lib/security/sanitize'

// Les textes générés sont stockés échappés (sanitizeDeep : qu&#39;elle). Le
// champ affiche le texte décodé et renvoie la saisie échappée une seule fois,
// au même format : ni entité visible, ni double échappement, ni HTML brut.

interface TextAreaFieldProps {
  value: string
  onChange: (value: string) => void
  label: string
  helpText?: string
  error?: string
  disabled?: boolean
  rows?: number
}

export function TextAreaField({ value, onChange, label, helpText, error, disabled, rows = 4 }: TextAreaFieldProps) {
  return (
    <label style={{ display: 'block', marginBottom: '12px' }}>
      <span style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>{label}</span>
      <textarea
        value={decodeHtmlEntities(value)}
        onChange={e => onChange(escapeHtmlText(e.target.value))}
        disabled={disabled}
        rows={rows}
        aria-invalid={!!error}
        style={{
          width: '100%',
          padding: '8px 10px',
          border: `1px solid ${error ? '#E53935' : '#E0E0E0'}`,
          borderRadius: '6px',
          fontSize: '13px',
          fontFamily: 'inherit',
          background: disabled ? '#F5F5F5' : '#FFF',
          resize: 'vertical',
        }}
      />
      {helpText && !error && <span style={{ fontSize: '11px', color: '#888', display: 'block', marginTop: '2px' }}>{helpText}</span>}
      {error && <span style={{ fontSize: '11px', color: '#E53935', display: 'block', marginTop: '2px' }}>{error}</span>}
    </label>
  )
}
