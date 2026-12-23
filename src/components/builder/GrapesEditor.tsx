'use client'

import { useEffect, useRef, useState } from 'react'
import type { Editor as GrapesEditorInstance } from 'grapesjs'
import 'grapesjs/dist/css/grapes.min.css'
import { enableButtonSpaces } from './button-space'
import Leadmeter from '@/components/dashboard/Leadmeter'

interface Props {
  html: string
  onSave?: (html: string, json: object) => void | Promise<void>
  /** HTML prêt à télécharger, ou null si l'export est bloqué. */
  prepareExport?: (html: string) => Promise<string | null>
}

type Device = 'desktop' | 'tablet' | 'mobile'

export default function GrapesEditor({ html, onSave, prepareExport }: Props) {
  const editorRef    = useRef<HTMLDivElement>(null)
  const gjsRef       = useRef<GrapesEditorInstance | null>(null)
  const debounceRef  = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [device,      setDevice]      = useState<Device>('desktop')
  const [saving,      setSaving]      = useState(false)
  const [saved,       setSaved]       = useState(false)
  const [liveHtml,    setLiveHtml]    = useState(html)

  /* ─── Init GrapesJS ─── */
  useEffect(() => {
    if (!editorRef.current || gjsRef.current) return

    let editor: GrapesEditorInstance

    const init = async () => {
      const gjs = await import('grapesjs')

      if (gjsRef.current) {
        gjsRef.current.destroy()
        gjsRef.current = null
      }

      editor = gjs.default.init({
        container: editorRef.current!,
        fromElement: false,
        components: html,
        height: '100%',
        width: 'auto',
        storageManager: false,
        undoManager: {},
        // Pas de plugins : on veut un canvas pur, sans panels parasites.
        // Notre toolbar custom (device switcher + Export + Save) gère tout.
        plugins: [],
        canvas: { styles: [], scripts: [] },
        deviceManager: {
          devices: [
            { name: 'Desktop', width: '' },
            { name: 'Tablet',  width: '768px', widthMedia: '768px' },
            { name: 'Mobile',  width: '390px', widthMedia: '480px' },
          ],
        },
        // On désactive tous les panels par défaut de GrapesJS (gauche/droite/top)
        panels: { defaults: [] },
        blockManager: { appendTo: '#__gjs_unused', blocks: [] },
        layerManager: { appendTo: '#__gjs_unused' },
        selectorManager: { appendTo: '#__gjs_unused' },
        traitManager: { appendTo: '#__gjs_unused' },
        styleManager: { appendTo: '#__gjs_unused', sectors: [] },
      })

      gjsRef.current = editor
      enableButtonSpaces(editor)

      /* ─── Leadmeter : écoute des events GrapesJS ─── */
      const scheduleUpdate = () => {
        if (debounceRef.current) clearTimeout(debounceRef.current)
        debounceRef.current = setTimeout(() => {
          if (!gjsRef.current) return
          const exportHtml = gjsRef.current.getHtml()
          const css        = gjsRef.current.getCss()
          const full = `<!DOCTYPE html><html><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><style>${css}</style></head><body>${exportHtml}</body></html>`
          setLiveHtml(full)
        }, 500)
      }

      editor.on('component:update',  scheduleUpdate)
      editor.on('component:add',     scheduleUpdate)
      editor.on('component:remove',  scheduleUpdate)
      editor.on('style:change',      scheduleUpdate)

      // Score initial
      scheduleUpdate()
    }

    init()

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      if (gjsRef.current) {
        gjsRef.current.destroy()
        gjsRef.current = null
      }
    }
  }, [html])

  /* ─── Device switcher ─── */
  useEffect(() => {
    if (!gjsRef.current) return
    const dm = gjsRef.current.DeviceManager
    if (device === 'desktop') dm.select('Desktop')
    else if (device === 'tablet') dm.select('Tablet')
    else dm.select('Mobile')
  }, [device])

  // Le préfixe exact sert à reconnaître une page retouchée ici (isGrapesHtml).
  function currentHtml(editor: GrapesEditorInstance): string {
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>${editor.getCss()}</style></head><body>${editor.getHtml()}</body></html>`
  }

  /* ─── Sauvegarder ─── */
  async function handleSave() {
    if (!gjsRef.current || !onSave) return
    setSaving(true)
    try {
      await onSave(currentHtml(gjsRef.current), gjsRef.current.getComponents())
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      // Message affiché par la page : ne pas annoncer « Sauvegardé ».
    } finally {
      setSaving(false)
    }
  }

  /* ─── Export HTML ─── */
  async function handleExport() {
    if (!gjsRef.current) return
    const raw = currentHtml(gjsRef.current)
    const ready = prepareExport ? await prepareExport(raw) : raw
    if (ready == null) return
    const full = ready.replace('<meta charset="UTF-8"/>', '<meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/>')
    const blob = new Blob([full], { type: 'text/html' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href = url; a.download = 'landing-page.html'; a.click()
    URL.revokeObjectURL(url)
  }

  /* ─── RENDER ─── */
  return (
    <div className="flex flex-col h-full bg-gray-100">

      {/* ── Toolbar ── */}
      <div className="flex items-center justify-between gap-2 bg-white border-b border-gray-200 px-3 sm:px-4 h-12 flex-shrink-0">

        {/* Device switcher */}
        <div className="flex gap-1 bg-gray-100 p-1 rounded-lg">
          {(['desktop','tablet','mobile'] as Device[]).map(d => (
            <button
              key={d}
              onClick={() => setDevice(d)}
              aria-label={d}
              aria-pressed={device === d}
              className={`px-2 sm:px-3 py-1 rounded-md whitespace-nowrap text-xs font-bold transition-all ${
                device === d
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              {d === 'desktop' ? '🖥' : d === 'tablet' ? '📱' : '📲'}<span className="hidden sm:inline"> {d}</span>
            </button>
          ))}
        </div>

        {/* Actions */}
        <div className="flex gap-2">
          <button
            onClick={handleExport}
            aria-label="Export HTML"
            className="text-xs font-semibold text-gray-500 hover:text-gray-800 px-2.5 sm:px-3 py-2 sm:py-1.5 whitespace-nowrap border border-gray-200 rounded-lg transition-colors"
          >
            Export<span className="hidden sm:inline"> HTML</span>
          </button>
          {onSave && (
            <button
              onClick={handleSave}
              disabled={saving}
              className={`text-xs font-bold px-3 sm:px-4 py-2 sm:py-1.5 whitespace-nowrap rounded-lg transition-all ${
                saved
                  ? 'bg-green-500 text-white'
                  : 'bg-purple-600 hover:bg-purple-700 text-white'
              }`}
            >
              {saved ? '✓ Sauvegardé' : saving ? '...' : 'Sauvegarder'}
            </button>
          )}
        </div>
      </div>

      {/* ── Body : canvas plein largeur + Leadmeter en overlay ── */}
      <div className="flex flex-1 overflow-hidden relative">

        {/* Canvas GrapesJS */}
        <div className="flex-1 overflow-hidden relative bg-white">
          <div
            ref={editorRef}
            className="absolute inset-0 gjs-konvert-root"
          />
        </div>

        {/* Leadmeter — overlay flottant (pill / drawer / icon) */}
        <Leadmeter html={liveHtml} />

      </div>

      {/* Container caché pour neutraliser tous les managers GrapesJS qu'on ne veut pas afficher */}
      <div id="__gjs_unused" style={{ display: 'none' }} />

      {/* Override CSS GrapesJS — canvas plein écran, pas de panels parasites */}
      <style jsx global>{`
        .gjs-konvert-root .gjs-editor {
          background: #ffffff !important;
        }
        .gjs-konvert-root .gjs-cv-canvas {
          width: 100% !important;
          left: 0 !important;
          top: 0 !important;
          height: 100% !important;
          background: #f5f4fa !important;
        }
        .gjs-konvert-root .gjs-pn-panels,
        .gjs-konvert-root .gjs-pn-views,
        .gjs-konvert-root .gjs-pn-views-container,
        .gjs-konvert-root .gjs-pn-options,
        .gjs-konvert-root .gjs-pn-devices-c,
        .gjs-konvert-root .gjs-pn-commands {
          display: none !important;
        }
        .gjs-konvert-root .gjs-frame-wrapper {
          padding: 16px !important;
        }
        .gjs-konvert-root .gjs-frame {
          border: 1px solid #e5e7eb !important;
          border-radius: 8px !important;
          box-shadow: 0 4px 12px rgba(0,0,0,0.05) !important;
          background: #ffffff !important;
        }
      `}</style>
    </div>
  )
}
