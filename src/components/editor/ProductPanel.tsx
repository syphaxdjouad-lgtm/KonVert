'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { getNestedValue, PRODUCT_PANEL_ID, useEditorStore } from './store'
import { productPaths, type ProductFieldId } from './editors/product'
import { isV3Style } from '@/lib/pages/v3-page'
import { textFieldActs } from './editors/effective-fields'
import { TextField, TextAreaField, SelectField } from './fields'
import { buyUrlError, normalizeBuyUrl } from '@/lib/pages/buy-link'
import { CURRENCY_OPTIONS, currencyDecimals, normalizeCurrency } from '@/lib/price/currency'
import { parsePrice } from '@/lib/price/parse-price'
import { toAmount } from '@/lib/utils/price'

interface DraftFieldProps {
  label: string
  /** Valeur enregistrée, affichée au premier rendu. */
  initial: string
  placeholder?: string
  inputMode: 'decimal' | 'url'
  helpText?: string
  warning?: string
  /** Message si la saisie est refusée, sinon null. */
  validate: (draft: string) => string | null
  onCommit: (draft: string) => void
  autoFocus?: boolean
}

/** Champ contrôlé à la saisie : le texte tapé reste affiché, même refusé. */
function DraftField({ label, initial, placeholder, inputMode, helpText, warning, validate, onCommit, autoFocus }: DraftFieldProps) {
  const [draft, setDraft] = useState(initial)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (autoFocus) ref.current?.focus() }, [autoFocus])
  const error = validate(draft)
  const note = error ?? warning ?? helpText
  return (
    <label style={{ display: 'block', marginBottom: '12px' }}>
      <span style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>{label}</span>
      <input
        ref={ref}
        type="text"
        inputMode={inputMode}
        value={draft}
        placeholder={placeholder}
        aria-invalid={!!error}
        onChange={e => { setDraft(e.target.value); onCommit(e.target.value) }}
        style={{
          width: '100%',
          padding: '8px 10px',
          border: `1px solid ${error ? '#E53935' : '#E0E0E0'}`,
          borderRadius: '6px',
          fontSize: '13px',
          background: '#FFF',
        }}
      />
      {note && <span style={{ fontSize: '11px', color: error || warning ? '#C62828' : '#6F6A63', display: 'block', marginTop: '2px' }}>{note}</span>}
    </label>
  )
}

const priceError = (currency: string) => (draft: string): string | null => {
  if (!draft.trim()) return null
  const amount = toAmount(parsePrice(draft, currency), currency)
  return amount == null || amount <= 0 ? 'Prix non reconnu. Exemple : 29,90' : null
}

/** Nom, accroche, prix, bouton et lien d'achat : ce qu'aucune section ne porte. */
export function ProductPanel({ focus }: { focus?: ProductFieldId | null }) {
  const templateId = useEditorStore(s => s.templateId)
  const landingData = useEditorStore(s => s.landingData)
  const edits = useEditorStore(s => s.sectionData[PRODUCT_PANEL_ID])
  const updateSectionField = useEditorStore(s => s.updateSectionField)
  const sectionCount = useEditorStore(s => s.sectionOrder.length)
  const paths = productPaths(templateId)

  const read = (id: ProductFieldId): string => {
    const edited = edits?.[paths[id]]
    const value = edited !== undefined ? edited : getNestedValue(landingData as unknown as Record<string, unknown>, paths[id])
    return value === undefined || value === null ? '' : String(value)
  }
  const write = (id: ProductFieldId, value: string) => updateSectionField(PRODUCT_PANEL_ID, paths[id], value)

  const showHeadline = useMemo(() => {
    const s = useEditorStore.getState()
    return textFieldActs({ ...s, templateId, landingData }, paths.headline)
  }, [templateId, landingData, paths.headline])

  const currency = normalizeCurrency(read('currency')) ?? 'EUR'
  const price = toAmount(read('price'), currency)
  const original = toAmount(read('original_price'), currency)

  function changeCurrency(next: string) {
    // « 1.299 » (3 décimales) se lirait 1299 dans une devise à 2 décimales.
    if (currencyDecimals(currency) > currencyDecimals(next)) {
      for (const id of ['price', 'original_price'] as const) {
        const amount = toAmount(read(id), currency)
        if (amount != null) write(id, String(Math.round(amount * 100) / 100))
      }
    }
    write('currency', next)
  }

  const commitPrice = (id: 'price' | 'original_price') => (draft: string) =>
    write(id, priceError(currency)(draft) ? '' : parsePrice(draft, currency) ?? '')

  // Page V3 qui ne peut pas être re-rendue : seul le lien d'achat s'applique
  // (posé à l'export), les autres champs resteraient sans effet.
  const frozen = isV3Style(templateId) && sectionCount === 0
  const buyUrlField = (
    <DraftField
      label="Lien d’achat"
      initial={read('buy_url')}
      placeholder="https://ta-boutique.com/products/…"
      inputMode="url"
      helpText="La page de ta boutique où mènent tous les boutons d’achat. En https."
      validate={d => (d.trim() ? buyUrlError(d) : 'Obligatoire pour exporter ou publier la page.')}
      onCommit={d => write('buy_url', normalizeBuyUrl(d) ?? '')}
      autoFocus={focus === 'buy_url'}
    />
  )
  if (frozen) {
    return (
      <div style={{ padding: '16px' }}>
        <p style={{ fontSize: '13px', color: '#6F6A63', lineHeight: 1.5, margin: '0 0 16px' }}>
          Cette page vient d’une ancienne version : ses textes et son prix ne sont plus modifiables ici. Génère-la de nouveau pour les changer.
        </p>
        {buyUrlField}
      </div>
    )
  }

  return (
    <div style={{ padding: '16px' }}>
      <TextField label="Nom du produit" value={read('product_name')} onChange={v => write('product_name', v)} />
      {showHeadline && <TextField label="Titre principal" value={read('headline')} onChange={v => write('headline', v)} />}
      <TextAreaField label="Sous-titre" value={read('subtitle')} onChange={v => write('subtitle', v)} rows={3} />
      <DraftField
        // Remonté au changement de devise : relit le montant enregistré.
        key={`price-${currency}`}
        label="Prix"
        initial={read('price')}
        placeholder="29,90"
        inputMode="decimal"
        validate={d => (d.trim() ? priceError(currency)(d) : 'Obligatoire pour exporter ou publier la page.')}
        onCommit={commitPrice('price')}
        autoFocus={focus === 'price'}
      />
      <DraftField
        key={`original-${currency}`}
        label="Prix barré (facultatif)"
        initial={read('original_price')}
        placeholder="39,90"
        inputMode="decimal"
        validate={priceError(currency)}
        warning={original != null && price != null && original <= price ? 'Doit être supérieur au prix pour être affiché.' : undefined}
        onCommit={commitPrice('original_price')}
        autoFocus={focus === 'original_price'}
      />
      <SelectField
        label="Devise"
        value={currency}
        onChange={changeCurrency}
        options={CURRENCY_OPTIONS.some(c => c.code === currency)
          ? CURRENCY_OPTIONS.map(c => ({ value: c.code, label: c.label }))
          : [{ value: currency, label: currency }, ...CURRENCY_OPTIONS.map(c => ({ value: c.code, label: c.label }))]}
        helpText="Le montant n’est pas converti."
      />
      <TextField label="Texte du bouton d’achat" value={read('cta')} onChange={v => write('cta', v)} />
      {buyUrlField}
    </div>
  )
}

