'use client'

interface Props {
  onKeep: () => void
  onReload: () => void
}

/** Page modifiée ailleurs depuis son ouverture : le client choisit, rien n'est écrasé sans lui. */
export function ConflictDialog({ onKeep, onReload }: Props) {
  return (
    <div className="fixed inset-0 flex items-center justify-center p-4" style={{ zIndex: 1200, background: 'rgba(26,26,46,0.35)' }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="conflict-title" aria-describedby="conflict-text" className="w-full max-w-md rounded-2xl p-6" style={{ background: '#fff', color: '#1a1a2e' }}>
        <h2 id="conflict-title" className="text-[16px] font-bold mb-2">Cette page a été modifiée ailleurs</h2>
        <p id="conflict-text" className="text-[13px] mb-5" style={{ color: '#5c5c7a' }}>
          Une autre version a été enregistrée depuis un autre onglet ou un autre appareil. Tes modifications d’ici ne sont pas encore enregistrées. Quelle version veux-tu garder ?
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <button autoFocus onClick={onReload} className="flex-1 text-[13px] font-bold px-4 py-2.5 rounded-xl border" style={{ borderColor: '#E3E3E8' }}>
            Ouvrir l’autre version
          </button>
          <button onClick={onKeep} className="flex-1 text-[13px] font-bold px-4 py-2.5 rounded-xl" style={{ background: '#7c3aed', color: '#fff' }}>
            Garder celle-ci
          </button>
        </div>
      </div>
    </div>
  )
}
