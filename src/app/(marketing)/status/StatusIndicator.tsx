'use client'

import { useEffect, useState } from 'react'

type HealthState = { kind: 'loading' } | { kind: 'ok'; checkedAt: string } | { kind: 'error' }

const STYLES: Record<HealthState['kind'], { box: string; dot: string; text: string }> = {
  loading: { box: 'bg-gray-50 border-gray-100', dot: 'bg-gray-300 animate-pulse', text: 'text-gray-600' },
  ok: { box: 'bg-emerald-50 border-emerald-100', dot: 'bg-emerald-500', text: 'text-emerald-700' },
  error: { box: 'bg-red-50 border-red-100', dot: 'bg-red-500', text: 'text-red-700' },
}

// Reads the real state of the app from /api/health in the visitor's browser.
// /api/health only proves the app answers; it does not check Supabase or
// third parties, so the wording stays limited to "the site responds".
export default function StatusIndicator() {
  const [state, setState] = useState<HealthState>({ kind: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/health', { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        const body: unknown = await res.json().catch(() => null)
        const ok =
          res.ok && typeof body === 'object' && body !== null && (body as { status?: unknown }).status === 'ok'
        setState(ok ? { kind: 'ok', checkedAt: new Date().toLocaleTimeString('fr-FR') } : { kind: 'error' })
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setState({ kind: 'error' })
      })
    return () => controller.abort()
  }, [])

  const style = STYLES[state.kind]
  const label =
    state.kind === 'loading'
      ? 'Vérification en cours…'
      : state.kind === 'ok'
        ? `Le site répond (vérifié à ${state.checkedAt})`
        : 'Le site ne répond pas correctement en ce moment'

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 px-5 py-3 rounded-2xl border mb-8 ${style.box}`}
    >
      <div className={`w-3 h-3 rounded-full ${style.dot}`} />
      <span className={`font-bold ${style.text}`}>{label}</span>
    </div>
  )
}
