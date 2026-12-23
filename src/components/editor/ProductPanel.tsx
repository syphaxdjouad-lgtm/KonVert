'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { getNestedValue, PRODUCT_PANEL_ID, useEditorStore } from './store'
import { productPaths, type ProductFieldId, type ProductFocus } from './editors/product'
import { textFieldActs } from './editors/effective-fields'
import { BuyButtonPicker } from './BuyButtonPicker'
import { TextField, TextAreaField, SelectField } from './fields'
import { buyUrlError, normalizeBuyUrl, readBuyChoice } from '@/lib/pages/buy-link'
import { CURRENCY_OPTIONS, currencyDecimals, currencyFits, normalizeCurrency } from '@/lib/price/currency'
import { parsePrice } from '@/lib/price/parse-price'
import { toAmount } from '@/lib/utils/price'

export const FROZEN_NOTICE =
  'Cette page a été retouchée ou vient d’une ancienne version. Pour ne rien perdre, son contenu reste tel quel : seuls son titre, son lien et ses boutons d’achat se règlent ici. Pour changer le reste, génère-la de nouveau.'

interface DraftFieldProps {
  label: string
  /** Texte tapé, sinon la valeur enregistrée. */
  value: string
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
function DraftField({ label, value, placeholder, inputMode, helpText, warning, validate, onCommit, autoFocus }: DraftFieldProps) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (autoFocus) ref.current?.focus() }, [autoFocus])
  const error = validate(value)
  const note = error ?? warning ?? helpText
  return (
    <label style={{ display: 'block', marginBottom: '12px' }}>
      <span style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>{label}</span>
      <input
        ref={ref}
        type="text"
        inputMode={inputMode}
        value={value}
        placeholder={placeholder}
        aria-invalid={!!error}
        onChange={e => onCommit(e.target.value)}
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
  if (!currencyFits(draft, currency)) return 'Ce prix semble être dans une autre devise que la page. Choisis la bonne devise ci-dessous.'
  const amount = toAmount(parsePrice(draft, currency), currency)
  return amount == null || amount <= 0 ? 'Prix non reconnu. Exemple : 29,90' : null
}

const acceptedPrice = (draft: string, currency: string) => (priceError(currency)(draft) ? '' : parsePrice(draft, currency) ?? '')

/** Nom, accroche, prix, bouton et lien d'achat : ce qu'aucune section ne porte. */
export function ProductPanel({ focus }: { focus?: ProductFocus | null }) {
  const templateId = useEditorStore(s => s.templateId)
  const landingData = useEditorStore(s => s.landingData)
  const edits = useEditorStore(s => s.sectionData[PRODUCT_PANEL_ID])
  const updateSectionField = useEditorStore(s => s.updateSectionField)
  const frozen = useEditorStore(s => s.frozen)
  const staticHtml = useEditorStore(s => s.staticHtml)
  const storedChoice = edits?.buy_buttons ?? landingData.buy_buttons
  const choice = useMemo(() => readBuyChoice(storedChoice), [storedChoice])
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

  // Texte tapé tel quel, affiché même s'il est refusé.
  const [drafts, setDrafts] = useState<Partial<Record<'price' | 'original_price' | 'buy_url', string>>>({})
  const keepDraft = (id: keyof typeof drafts, draft?: string) => setDrafts(d => ({ ...d, [id]: draft }))

  function changeCurrency(next: string) {
    for (const id of ['price', 'original_price'] as const) {
      const draft = drafts[id]
      // Montant refusé dans l'ancienne devise : relu dans la nouvelle.
      if (draft && priceError(currency)(draft)) write(id, acceptedPrice(draft, next))
      else keepDraft(id)
    }
    // « 1.299 » (3 décimales) se lirait 1299 dans une devise à 2 décimales.
    if (currencyDecimals(currency) > currencyDecimals(next)) {
      for (const id of ['price', 'original_price'] as const) {
        const amount = drafts[id] && priceError(currency)(drafts[id]) ? null : toAmount(read(id), currency)
        if (amount != null) write(id, String(Math.round(amount * 100) / 100))
      }
    }
    write('currency', next)
  }

  const commitPrice = (id: 'price' | 'original_price') => (draft: string) => {
    keepDraft(id, draft)
    write(id, acceptedPrice(draft, currency))
  }

  const buyUrlField = (
    <DraftField
      label="Lien d’achat"
      value={drafts.buy_url ?? read('buy_url')}
      placeholder="https://ta-boutique.com/products/…"
      inputMode="url"
      helpText="La page de ta boutique où mènent tous les boutons d’achat. En https."
      validate={d => (d.trim() ? buyUrlError(d) : 'Obligatoire pour exporter ou publier la page.')}
      onCommit={d => { keepDraft('buy_url', d); write('buy_url', normalizeBuyUrl(d) ?? '') }}
      autoFocus={focus === 'buy_url'}
    />
  )
  if (frozen) {
    return (
      <div style={{ padding: '16px' }}>
        <p style={{ fontSize: '13px', color: '#6F6A63', lineHeight: 1.5, margin: '0 0 16px' }}>
          {FROZEN_NOTICE}
        </p>
        {buyUrlField}
        {staticHtml && (
          <BuyButtonPicker
            html={staticHtml}
            page={{ cta: landingData.cta, _template_slug: templateId }}
            choice={choice}
            onConfirm={next => updateSectionField(PRODUCT_PANEL_ID, 'buy_buttons', next)}
          />
        )}
      </div>
    )
  }

  return (
    <div style={{ padding: '16px' }}>
      <TextField label="Nom du produit" value={read('product_name')} onChange={v => write('product_name', v)} />
      {showHeadline && <TextField label="Titre principal" value={read('headline')} onChange={v => write('headline', v)} />}
      <TextAreaField label="Sous-titre" value={read('subtitle')} onChange={v => write('subtitle', v)} rows={3} />
      <DraftField
        label="Prix"
        value={drafts.price ?? read('price')}
        placeholder="29,90"
        inputMode="decimal"
        validate={d => (d.trim() ? priceError(currency)(d) : 'Obligatoire pour exporter ou publier la page.')}
        onCommit={commitPrice('price')}
        autoFocus={focus === 'price'}
      />
      <DraftField
        label="Prix barré (facultatif)"
        value={drafts.original_price ?? read('original_price')}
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

