'use client'

import dynamic from 'next/dynamic'

// GrapesJS DOIT être importé en client-side uniquement — pas de SSR
const GrapesEditor = dynamic(() => import('./GrapesEditor'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full bg-gray-50">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-gray-400 font-medium">Chargement du builder...</p>
      </div>
    </div>
  ),
})

interface Props {
  html: string
  onSave?: (html: string, json: object) => void | Promise<void>
  /** HTML prêt à télécharger, ou null si l'export est bloqué. */
  prepareExport?: (html: string) => Promise<string | null>
}

export default function BuilderLoader({ html, onSave, prepareExport }: Props) {
  return <GrapesEditor html={html} onSave={onSave} prepareExport={prepareExport} />
}
