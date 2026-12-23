'use client'

import { useId, useMemo, useState } from 'react'
import { listButtons, ownBuyLabels, unsureButtons, type BuyButtonChoice } from '@/lib/pages/buy-link'

interface Props {
  /** HTML enregistré d'une page qui ne se recalcule plus. */
  html: string
  /** Données de la page : texte de son bouton et gabarit. */
  page: { cta?: unknown; _template_slug?: unknown }
  choice: BuyButtonChoice
  onConfirm: (choice: BuyButtonChoice) => void
  busy?: boolean
}

/** Le client désigne les boutons d'achat parmi ceux de sa page. */
export function BuyButtonPicker({ html, page, choice, onConfirm, busy }: Props) {
  const { cta, _template_slug: slug } = page
  const { buttons, unsure } = useMemo(() => {
    const own = ownBuyLabels({ cta, _template_slug: slug })
    const unsure = new Set(unsureButtons(html, own, choice))
    // Ceux qui comptent d'abord : achats, puis doutes, puis le reste.
    const rank = (b: { buy: boolean; label: string; visible: boolean }) => (!b.visible ? 3 : b.buy ? 0 : unsure.has(b.label) ? 1 : 2)
    return { buttons: listButtons(html, own, choice).sort((a, b) => rank(a) - rank(b)), unsure }
  }, [html, cta, slug, choice])
  const [edits, setEdits] = useState<BuyButtonChoice>({})
  const isBuy = (b: { key: string; buy: boolean }) => edits[b.key] ?? b.buy
  // Un bouton caché, seul, laisserait la page sans moyen d'acheter.
  const none = !buttons.some((b) => isBuy(b) && b.visible)

  const blocked = !none ? null
    : !buttons.some((b) => b.visible) ? 'Aucun bouton de cette page n’est affiché : tes visiteurs ne pourraient pas commander. Génère la page de nouveau.'
    : buttons.some(isBuy) ? 'Le bouton coché n’est pas affiché sur la page : tes visiteurs ne le verraient pas. Coche aussi un bouton affiché.'
    : 'Coche au moins un bouton pour valider.'
  const reasonId = useId()

  if (buttons.length === 0) {
    return <p style={{ fontSize: '13px', color: '#6F6A63', margin: 0 }}>Cette page ne contient aucun bouton ni lien.</p>
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onConfirm(Object.fromEntries(buttons.filter((b) => !b.locked).map((b) => [b.key, isBuy(b)])))
      }}
    >
      <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
        <legend style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', padding: 0 }}>Boutons d’achat</legend>
        <p style={{ fontSize: '12px', color: '#6F6A63', lineHeight: 1.45, margin: '0 0 8px' }}>
          Coche les boutons qui doivent mener à ton lien d’achat. Le reste de la page ne change pas.
        </p>
        <div style={{ maxHeight: '260px', overflowY: 'auto', border: '1px solid #E0E0E0', borderRadius: '6px' }}>
          {buttons.map((b) => (
            <label key={b.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px', fontSize: '13px', color: '#1A1A1A', borderBottom: '1px solid #F0F0F0' }}>
              <input
                type="checkbox"
                checked={isBuy(b)}
                disabled={b.locked}
                onChange={(e) => setEdits((prev) => ({ ...prev, [b.key]: e.target.checked }))}
              />
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{b.label}</span>
              {!b.visible && <span style={{ marginLeft: 'auto', fontSize: '11px', color: '#6F6A63', flexShrink: 0 }}>non affiché</span>}
              {b.visible && unsure.has(b.label) && <span style={{ marginLeft: 'auto', fontSize: '11px', color: '#8A5A00', flexShrink: 0 }}>à vérifier</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <button
        type="submit"
        disabled={none || busy}
        aria-describedby={blocked ? reasonId : undefined}
        style={{ marginTop: '10px', width: '100%', padding: '10px', borderRadius: '8px', border: 0, background: '#5B47F5', color: '#FFFFFF', fontSize: '13px', fontWeight: 600, opacity: none || busy ? 0.5 : 1, cursor: none || busy ? 'default' : 'pointer' }}
      >
        Valider ces boutons
      </button>
      {blocked && <p id={reasonId} style={{ margin: '6px 0 0', fontSize: '12px', lineHeight: 1.45, color: '#8A5A00' }}>{blocked}</p>}
    </form>
  )
}
