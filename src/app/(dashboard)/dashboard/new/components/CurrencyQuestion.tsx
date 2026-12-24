'use client'

import { useState } from 'react'
import { CURRENCY_OPTIONS } from '@/lib/price/currency'

interface Props {
  price: string
  suggestion?: string
  onAnswer: (currency: string | null) => void
}

/** Devise absente ou ambiguë (« 49 $ ») : la demander, jamais la deviner. */
export function CurrencyQuestion({ price, suggestion, onAnswer }: Props) {
  const [currency, setCurrency] = useState(suggestion ?? '')
  const known = CURRENCY_OPTIONS.some(c => c.code === suggestion)
  return (
    <form
      onSubmit={e => { e.preventDefault(); if (currency) onAnswer(currency) }}
      className="flex items-center justify-center h-full px-4"
      style={{ minHeight: '60vh' }}
    >
      <div className="w-full max-w-sm bg-white border rounded-2xl p-6" style={{ borderColor: '#E3E3E8' }}>
        <h2 className="text-lg font-black mb-2" style={{ color: '#1a1a2e' }}>Dans quelle devise est ce prix&nbsp;?</h2>
        <p className="text-[13px] mb-4" style={{ color: '#5c5c7a' }}>
          Prix lu : <strong>{price}</strong>. Sa devise n&apos;est pas claire, et on ne veut pas afficher un prix faux. Le montant n&apos;est pas converti.
        </p>
        <label htmlFor="currency-question" className="block text-[13px] font-bold mb-1.5" style={{ color: '#1a1a2e' }}>Devise</label>
        <select
          id="currency-question"
          autoFocus
          value={currency}
          onChange={e => setCurrency(e.target.value)}
          className="w-full border rounded-xl px-4 py-3 text-[13px] outline-none mb-4"
          style={{ borderColor: '#E3E3E8', background: '#fff', color: '#1a1a2e' }}
        >
          <option value="" disabled>Choisis une devise</option>
          {suggestion && !known && <option value={suggestion}>{suggestion}</option>}
          {CURRENCY_OPTIONS.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
        </select>
        <div className="flex gap-3">
          <button type="button" onClick={() => onAnswer(null)} className="text-[13px] font-bold px-4 py-2.5 rounded-xl border" style={{ borderColor: '#E3E3E8', color: '#1a1a2e' }}>Annuler</button>
          <button type="submit" disabled={!currency} className="flex-1 text-[13px] font-bold px-4 py-2.5 rounded-xl disabled:opacity-50" style={{ background: '#7c3aed', color: '#fff' }}>Continuer</button>
        </div>
      </div>
    </form>
  )
}
