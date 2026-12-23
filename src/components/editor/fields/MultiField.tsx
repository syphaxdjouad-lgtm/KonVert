'use client'

import type { SelectOption } from './SelectField'

interface MultiFieldProps {
  value: string[]
  onChange: (value: string[]) => void
  label: string
  options: SelectOption[]
  helpText?: string
}

/** Cases à cocher. La dernière reste cochée : une liste vide rendrait la liste par défaut. */
export function MultiField({ value, onChange, label, options, helpText }: MultiFieldProps) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: '0 0 12px' }}>
      <legend style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', padding: 0 }}>{label}</legend>
      {options.map(opt => {
        const checked = value.includes(opt.value)
        return (
          <label key={opt.value} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', padding: '5px 0', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={checked}
              disabled={checked && value.length === 1}
              onChange={() => onChange(options.map(o => o.value).filter(v => (v === opt.value ? !checked : value.includes(v))))}
            />
            {opt.label}
          </label>
        )
      })}
      {helpText && <span style={{ fontSize: '11px', color: '#6F6A63', display: 'block', marginTop: '4px' }}>{helpText}</span>}
    </fieldset>
  )
}
