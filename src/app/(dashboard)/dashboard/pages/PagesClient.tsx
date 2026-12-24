'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import Link from 'next/link'
import {
  Plus, Pencil, Clock, FileText, Eye, Zap, Download,
  FlaskConical, Search, X, ChevronDown, SlidersHorizontal, Globe, Trash2, Loader2,
} from 'lucide-react'
import type { Page, Store } from '@/types'
import { decodeHtmlEntities } from '@/lib/utils/html'
import { formatPagesCount } from './pages-count'
import { formatPageDate, formatCount } from './format'

// Page-level A/B split is not wired into published pages yet (see below).
const AB_TEST_ENABLED = false

type SortKey = 'created_desc' | 'created_asc' | 'views_desc' | 'title_asc'
type StatusFilter = 'all' | 'draft' | 'published' | 'archived'

const STATUS_TABS: { key: StatusFilter; label: string }[] = [
  { key: 'all',       label: 'Toutes' },
  { key: 'published', label: 'Publiées' },
  { key: 'draft',     label: 'Brouillons' },
  { key: 'archived',  label: 'Archivées' },
]

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'created_desc', label: 'Plus récentes' },
  { key: 'created_asc',  label: 'Plus anciennes' },
  { key: 'views_desc',   label: 'Plus vues' },
  { key: 'title_asc',    label: 'Nom A → Z' },
]

export default function PagesClient({ pages: initialPages, stores }: { pages: Page[]; stores: Store[] }) {
  // Copie locale : une suppression retire la page sans recharger la liste.
  const [pages,      setPages]      = useState<Page[]>(initialPages)
  const [toDelete,   setToDelete]   = useState<Page | null>(null)
  const [search,     setSearch]     = useState('')
  const [status,     setStatus]     = useState<StatusFilter>('all')
  const [storeId,    setStoreId]    = useState<string>('all')
  const [sort,       setSort]       = useState<SortKey>('created_desc')
  const [sortOpen,   setSortOpen]   = useState(false)
  const [storeOpen,  setStoreOpen]  = useState(false)

  const hasFilters = search !== '' || status !== 'all' || storeId !== 'all' || sort !== 'created_desc'

  const filtered = useMemo(() => {
    let list = [...pages]

    if (search.trim()) {
      const q = search.trim().toLowerCase()
      list = list.filter(p => decodeHtmlEntities(p.title || '').toLowerCase().includes(q))
    }

    if (status !== 'all') {
      list = list.filter(p => p.status === status)
    }

    if (storeId !== 'all') {
      list = list.filter(p => p.store_id === storeId)
    }

    switch (sort) {
      case 'created_asc':  list.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()); break
      case 'views_desc':   list.sort((a, b) => (b.views || 0) - (a.views || 0)); break
      case 'title_asc':    list.sort((a, b) => (a.title || '').localeCompare(b.title || '')); break
      default:             list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()); break
    }

    return list
  }, [pages, search, status, storeId, sort])

  const published  = pages.filter(p => p.status === 'published').length
  const totalViews = pages.reduce((s, p) => s + (p.views || 0), 0)

  function resetFilters() {
    setSearch('')
    setStatus('all')
    setStoreId('all')
    setSort('created_desc')
  }

  const selectedStore = stores.find(s => s.id === storeId)
  const selectedSort  = SORT_OPTIONS.find(o => o.key === sort)!

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-black" style={{ color: '#111' }}>Mes pages</h1>
          <p className="text-sm mt-1" style={{ color: '#6b7280' }}>
            {formatPagesCount(filtered.length, pages.length)}
          </p>
        </div>
        <Link
          href="/dashboard/new"
          className="flex items-center gap-2 text-white font-bold text-sm py-2.5 px-4 rounded-xl transition-all hover:opacity-90 hover:scale-105"
          style={{ background: 'linear-gradient(135deg, #7c3aed, #6d28d9)', boxShadow: '0 4px 14px rgba(124,58,237,0.35)' }}
        >
          <Plus className="w-4 h-4" />
          Nouvelle page
        </Link>
      </div>

      {/* Stats */}
      {pages.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-6">
          {[
            { icon: <FileText className="w-4 h-4" />, label: 'Total', value: pages.length, color: '#7c3aed', bg: 'rgba(124,58,237,0.08)' },
            { icon: <Globe    className="w-4 h-4" />, label: 'Publiées', value: published, color: '#16a34a', bg: 'rgba(22,163,74,0.08)' },
            { icon: <Eye      className="w-4 h-4" />, label: 'Vues totales', value: formatCount(totalViews), color: '#2563eb', bg: 'rgba(37,99,235,0.08)' },
          ].map(s => (
            <div key={s.label} className="rounded-2xl p-3 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-4 min-w-0" style={{ background: '#fff', border: '1px solid #e5e7eb' }}>
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: s.bg, color: s.color }}>
                {s.icon}
              </div>
              <div className="min-w-0">
                <div className="text-xl sm:text-2xl font-black" style={{ color: '#111' }}>{s.value}</div>
                <div className="text-[11px] sm:text-xs font-semibold leading-tight" style={{ color: '#9ca3af' }}>{s.label}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Barre filtres */}
      {pages.length > 0 && (
        <div className="flex flex-col gap-3 mb-5">
          {/* Ligne 1 : recherche + store + tri */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* Search */}
            <div className="relative basis-full sm:basis-0 sm:flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#9ca3af' }} />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher une page..."
                className="w-full pl-9 pr-4 py-2.5 rounded-xl text-sm font-medium outline-none transition-all"
                style={{
                  background: '#fff',
                  border: '1px solid #e5e7eb',
                  color: '#111',
                }}
                onFocus={e => (e.currentTarget.style.borderColor = '#7c3aed')}
                onBlur={e => (e.currentTarget.style.borderColor = '#e5e7eb')}
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                  style={{ color: '#9ca3af' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Store filter */}
            {stores.length > 0 && (
              <div className="relative">
                <button
                  onClick={() => { setStoreOpen(o => !o); setSortOpen(false) }}
                  className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all"
                  style={{
                    background: storeId !== 'all' ? 'rgba(124,58,237,0.08)' : '#fff',
                    border: `1px solid ${storeId !== 'all' ? '#7c3aed' : '#e5e7eb'}`,
                    color: storeId !== 'all' ? '#7c3aed' : '#374151',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  {selectedStore ? selectedStore.name : 'Tous les stores'}
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {storeOpen && (
                  <div
                    className="absolute top-11 right-0 rounded-xl overflow-hidden z-50"
                    style={{ background: '#fff', border: '1px solid #e5e7eb', boxShadow: '0 8px 24px rgba(0,0,0,0.1)', minWidth: 180 }}
                  >
                    {[{ id: 'all', name: 'Tous les stores' }, ...stores].map(s => (
                      <button
                        key={s.id}
                        onClick={() => { setStoreId(s.id); setStoreOpen(false) }}
                        className="w-full text-left px-4 py-2.5 text-sm font-medium transition-colors hover:bg-gray-50"
                        style={{ color: storeId === s.id ? '#7c3aed' : '#374151', fontWeight: storeId === s.id ? 700 : 500 }}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Sort */}
            <div className="relative">
              <button
                onClick={() => { setSortOpen(o => !o); setStoreOpen(false) }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all"
                style={{
                  background: sort !== 'created_desc' ? 'rgba(124,58,237,0.08)' : '#fff',
                  border: `1px solid ${sort !== 'created_desc' ? '#7c3aed' : '#e5e7eb'}`,
                  color: sort !== 'created_desc' ? '#7c3aed' : '#374151',
                  whiteSpace: 'nowrap',
                }}
              >
                {selectedSort.label}
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {sortOpen && (
                <div
                  className="absolute top-11 right-0 rounded-xl overflow-hidden z-50"
                  style={{ background: '#fff', border: '1px solid #e5e7eb', boxShadow: '0 8px 24px rgba(0,0,0,0.1)', minWidth: 160 }}
                >
                  {SORT_OPTIONS.map(o => (
                    <button
                      key={o.key}
                      onClick={() => { setSort(o.key); setSortOpen(false) }}
                      className="w-full text-left px-4 py-2.5 text-sm transition-colors hover:bg-gray-50"
                      style={{ color: sort === o.key ? '#7c3aed' : '#374151', fontWeight: sort === o.key ? 700 : 500 }}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Reset */}
            {hasFilters && (
              <button
                onClick={resetFilters}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all hover:bg-red-50"
                style={{ color: '#ef4444', border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.05)' }}
              >
                <X className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>

          {/* Ligne 2 : onglets statut */}
          <div className="flex items-center gap-1 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            {STATUS_TABS.map(tab => {
              const count = tab.key === 'all' ? pages.length : pages.filter(p => p.status === tab.key).length
              return (
                <button
                  key={tab.key}
                  onClick={() => setStatus(tab.key)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex-shrink-0 whitespace-nowrap"
                  style={{
                    background: status === tab.key ? '#7c3aed' : 'transparent',
                    color: status === tab.key ? '#fff' : '#6b7280',
                  }}
                >
                  {tab.label}
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px] font-black"
                    style={{
                      background: status === tab.key ? 'rgba(255,255,255,0.2)' : '#f3f4f6',
                      color: status === tab.key ? '#fff' : '#9ca3af',
                    }}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Liste / Empty */}
      {pages.length === 0 ? (
        <EmptyStateNoPages />
      ) : filtered.length === 0 ? (
        <EmptyStateFiltered onReset={resetFilters} search={search} />
      ) : (
        <div className="rounded-2xl overflow-hidden" style={{ border: '1px solid #e5e7eb', background: '#fff' }}>
          <div className="hidden sm:grid px-5 py-3 text-xs font-bold uppercase tracking-wide" style={{ color: '#9ca3af', borderBottom: '1px solid #f3f4f6', gridTemplateColumns: DESKTOP_COLUMNS }}>
            <span>Page</span>
            <span className="text-center">Statut</span>
            <span className="text-right">Vues</span>
            <span className="text-right">Clics</span>
            <span className="text-right">Actions</span>
          </div>
          {filtered.map((page, i) => (
            <PageRow key={page.id} page={page} last={i === filtered.length - 1} onDelete={() => setToDelete(page)} />
          ))}
        </div>
      )}

      {toDelete && (
        <DeletePageDialog
          page={toDelete}
          onCancel={() => setToDelete(null)}
          onDeleted={(id) => {
            setPages(list => list.filter(p => p.id !== id))
            setToDelete(null)
          }}
        />
      )}
    </div>
  )
}

// Desktop : colonne actions élargie pour le bouton Supprimer (5 icônes max).
const DESKTOP_COLUMNS = '1fr 100px 80px 80px 170px'

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  draft:     { label: 'Brouillon', color: '#92400e', bg: 'rgba(251,191,36,0.12)' },
  published: { label: 'Publié',    color: '#166534', bg: 'rgba(22,163,74,0.1)' },
  archived:  { label: 'Archivé',   color: '#374151', bg: 'rgba(107,114,128,0.1)' },
}

function pageTitle(page: Page): string {
  return decodeHtmlEntities(page.title || '') || 'Sans titre'
}

function PageRow({ page, last, onDelete }: { page: Page; last: boolean; onDelete: () => void }) {
  const st  = STATUS_CONFIG[page.status] || STATUS_CONFIG.draft
  const ctr = (page.views || 0) > 0
    ? (((page.cta_clicks || 0) / page.views) * 100).toFixed(1)
    : null
  const title = pageTitle(page)
  const border = last ? 'none' : '1px solid #f3f4f6'

  return (
    <>
      {/* Mobile (< 640 px) : carte empilée, titre + statut + date + actions visibles */}
      <div className="sm:hidden px-4 py-4" style={{ borderBottom: border }}>
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(124,58,237,0.08)' }}>
            <FileText className="w-4 h-4" style={{ color: '#7c3aed' }} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-bold text-sm break-words" style={{ color: '#111' }}>{title}</div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style={{ color: '#9ca3af' }}>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ background: st.bg, color: st.color }}>
                {st.label}
              </span>
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatPageDate(page.created_at)}
              </span>
              <span>{formatCount(page.views || 0)} vues · {formatCount(page.cta_clicks || 0)} clics</span>
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-end gap-1">
          <PageActions page={page} title={title} onDelete={onDelete} />
        </div>
      </div>

      {/* Desktop : ligne de tableau */}
      <div
        className="hidden sm:grid px-5 py-4 items-center hover:bg-gray-50 transition-colors"
        style={{ gridTemplateColumns: DESKTOP_COLUMNS, borderBottom: border }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(124,58,237,0.08)' }}>
            <FileText className="w-4 h-4" style={{ color: '#7c3aed' }} />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm truncate" style={{ color: '#111' }}>{title}</div>
            <div className="text-xs truncate mt-0.5 flex items-center gap-1" style={{ color: '#9ca3af' }}>
              <Clock className="w-3 h-3" />
              {formatPageDate(page.created_at)}
            </div>
          </div>
        </div>

        <div className="flex justify-center">
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full" style={{ background: st.bg, color: st.color }}>
            {st.label}
          </span>
        </div>

        <div className="text-right font-bold text-sm" style={{ color: '#374151' }}>
          {formatCount(page.views || 0)}
        </div>

        <div className="text-right">
          <div className="font-bold text-sm" style={{ color: '#7c3aed' }}>{formatCount(page.cta_clicks || 0)}</div>
          {ctr && <div className="text-[10px] font-semibold" style={{ color: '#9ca3af' }}>CTR {ctr}%</div>}
        </div>

        <div className="flex items-center justify-end gap-1">
          <PageActions page={page} title={title} onDelete={onDelete} />
        </div>
      </div>
    </>
  )
}

function PageActions({ page, title, onDelete }: { page: Page; title: string; onDelete: () => void }) {
  return (
    <>
      {page.status === 'published' && page.published_url && (
        <a
          href={page.published_url}
          target="_blank"
          rel="noopener noreferrer"
          className="p-2 rounded-lg transition-colors text-gray-400 hover:text-purple-600 hover:bg-purple-50"
          title="Voir la page publiée"
          aria-label={`Voir la page publiée « ${title} »`}
        >
          <Eye className="w-4 h-4" />
        </a>
      )}
      {/* A/B test entry point hidden on purpose: no published or exported page
          calls /api/ab, so traffic is never split between variants and a test
          created here would never collect data. The /dashboard/pages/[id]/ab-test
          screen and the API stay in place; re-enable once the published page
          script fetches its variant from /api/ab. */}
      {AB_TEST_ENABLED && (page.status === 'published' ? (
        <Link
          href={`/dashboard/pages/${page.id}/ab-test`}
          className="p-2 rounded-lg transition-colors text-gray-400 hover:text-purple-600 hover:bg-purple-50"
          title="A/B Test"
          aria-label={`A/B test de « ${title} »`}
        >
          <FlaskConical className="w-4 h-4" />
        </Link>
      ) : (
        <span
          className="p-2 rounded-lg text-gray-300 cursor-not-allowed"
          title="A/B Test disponible une fois la page publiée"
        >
          <FlaskConical className="w-4 h-4" />
        </span>
      ))}
      <Link
        href={`/dashboard/new?page_id=${page.id}`}
        className="p-2 rounded-lg transition-colors"
        style={{ color: '#9ca3af' }}
        title="Modifier"
        aria-label={`Modifier « ${title} »`}
      >
        <Pencil className="w-4 h-4" />
      </Link>
      {page.html_content && (
        <button
          onClick={async () => {
            // Même chemin que la publication : page re-rendue avec le moteur
            // actuel, sans balisage éditeur, bloquée si le prix manque.
            const [{ renderPageForExport }, { unsureButtonsMessage }] = await Promise.all([import('@/lib/pages/export-page'), import('@/lib/pages/buy-link')])
            const exported = renderPageForExport(page)
            if (!exported.ok) {
              if (exported.code === 'BUY_BUTTON_MISSING') {
                window.alert(exported.message)
                return
              }
              const focus = exported.code === 'BUY_URL_MISSING' ? 'buy_url' : exported.code === 'BUY_BUTTON_CHOICE' ? 'buy_buttons' : 'price'
              if (window.confirm(`${exported.message}\n\nOuvrir l’éditeur maintenant ?`)) {
                window.location.href = `/dashboard/new?page_id=${page.id}&focus=${focus}`
              }
              return
            }
            if (exported.unsure.length > 0 && window.confirm(`${unsureButtonsMessage(exported.unsure)}\n\nOK pour les vérifier dans l’éditeur, Annuler pour exporter la page ainsi.`)) {
              window.location.href = `/dashboard/new?page_id=${page.id}&focus=buy_buttons`
              return
            }
            const blob = new Blob([exported.html], { type: 'text/html' })
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = `konvert-${(page.title || 'page').replace(/\s+/g, '-').toLowerCase()}.html`
            a.click()
            URL.revokeObjectURL(url)
          }}
          className="p-2 rounded-lg transition-colors text-gray-400 hover:text-purple-600 hover:bg-purple-50"
          title="Exporter HTML"
          aria-label={`Exporter « ${title} » en HTML`}
        >
          <Download className="w-4 h-4" />
        </button>
      )}
      <button
        type="button"
        onClick={onDelete}
        className="p-2 rounded-lg transition-colors text-gray-400 hover:text-red-600 hover:bg-red-50"
        title="Supprimer"
        aria-label={`Supprimer « ${title} »`}
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </>
  )
}

function DeletePageDialog({ page, onCancel, onDeleted }: {
  page: Page
  onCancel: () => void
  onDeleted: (id: string) => void
}) {
  const [deleting, setDeleting] = useState(false)
  const [error,    setError]    = useState<string | null>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const title = pageTitle(page)

  useEffect(() => {
    cancelRef.current?.focus()
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !deleting) onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [deleting, onCancel])

  async function confirmDelete() {
    setDeleting(true)
    setError(null)
    try {
      const res = await fetch(`/api/pages/${page.id}`, { method: 'DELETE' })
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(json?.error || 'Suppression impossible. Réessaie dans un instant.')
      }
      onDeleted(page.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.')
      setDeleting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4"
      style={{ background: 'rgba(17,17,17,0.45)' }}
      onClick={() => { if (!deleting) onCancel() }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-page-title"
        aria-describedby="delete-page-desc"
        className="w-full max-w-md rounded-2xl p-6"
        style={{ background: '#fff', boxShadow: '0 20px 50px rgba(0,0,0,0.2)' }}
        onClick={e => e.stopPropagation()}
      >
        <h2 id="delete-page-title" className="text-base font-black break-words" style={{ color: '#111' }}>
          Supprimer définitivement « {title} » ?
        </h2>
        <p id="delete-page-desc" className="mt-2 text-sm leading-relaxed" style={{ color: '#6b7280' }}>
          La page, ses statistiques et ses A/B tests seront effacés. Cette action est irréversible
          et le crédit utilisé pour la générer n&apos;est pas rendu.
          {page.status === 'published' && ' La version déjà publiée sur ta boutique reste en ligne : retire-la depuis ta plateforme.'}
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold" style={{ color: '#dc2626' }}>{error}</p>
        )}
        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="px-4 py-2.5 rounded-xl text-sm font-bold transition-colors hover:bg-gray-50"
            style={{ border: '1px solid #e5e7eb', color: '#374151', background: '#fff' }}
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={confirmDelete}
            disabled={deleting}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-70"
            style={{ background: '#dc2626' }}
          >
            {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            Supprimer définitivement
          </button>
        </div>
      </div>
    </div>
  )
}

function EmptyStateNoPages() {
  return (
    <div className="text-center py-20 rounded-3xl relative overflow-hidden" style={{ border: '1px solid #e5e7eb', background: 'linear-gradient(180deg, #fafaff 0%, #ffffff 100%)' }}>
      {/* Halo décoratif */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-96 rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(124,58,237,0.12) 0%, transparent 70%)' }} aria-hidden />

      <div className="relative">
        <div className="w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-6" style={{ background: 'linear-gradient(135deg, #7c3aed, #6d28d9)', boxShadow: '0 12px 40px rgba(124,58,237,0.3)' }}>
          <Zap className="w-10 h-10 text-white" />
        </div>

        <h3 className="font-black text-2xl mb-2" style={{ color: '#111', letterSpacing: '-0.02em' }}>Crée ta première page</h3>
        <p className="text-sm mb-8 max-w-md mx-auto leading-relaxed" style={{ color: '#6b7280' }}>
          Colle une URL produit ou saisis-la manuellement. L&apos;IA génère ta landing optimisée conversion en moins d’une minute.
        </p>

        {/* Étapes — visuel rapide */}
        <div className="flex items-center justify-center gap-2 mb-8 text-xs flex-wrap px-4" style={{ color: '#6b7280' }}>
          <span className="px-3 py-1.5 rounded-full font-bold" style={{ background: '#f3f0ff', color: '#7c3aed' }}>1. URL produit</span>
          <span aria-hidden>→</span>
          <span className="px-3 py-1.5 rounded-full font-bold" style={{ background: '#f3f0ff', color: '#7c3aed' }}>2. Style</span>
          <span aria-hidden>→</span>
          <span className="px-3 py-1.5 rounded-full font-bold" style={{ background: '#f3f0ff', color: '#7c3aed' }}>3. Publie</span>
        </div>

        <div className="flex items-center justify-center gap-3 flex-wrap">
          <Link
            href="/dashboard/new"
            className="inline-flex items-center gap-2 text-white font-bold text-sm py-3 px-6 rounded-xl transition-all hover:opacity-90"
            style={{ background: 'linear-gradient(135deg, #7c3aed, #6d28d9)', boxShadow: '0 4px 14px rgba(124,58,237,0.35)' }}
          >
            <Plus className="w-4 h-4" />
            Créer ma première page
          </Link>
          <Link
            href="/templates"
            className="inline-flex items-center gap-2 font-bold text-sm py-3 px-6 rounded-xl transition-all hover:bg-gray-50"
            style={{ background: '#fff', color: '#374151', border: '1px solid #e5e7eb' }}
          >
            Voir des exemples
          </Link>
        </div>
      </div>
    </div>
  )
}

function EmptyStateFiltered({ onReset, search }: { onReset: () => void; search: string }) {
  return (
    <div className="text-center py-20 rounded-2xl" style={{ border: '2px dashed #e5e7eb', background: '#fff' }}>
      <div className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: 'rgba(107,114,128,0.08)' }}>
        <Search className="w-7 h-7" style={{ color: '#9ca3af' }} />
      </div>
      <h3 className="font-black text-base mb-1.5" style={{ color: '#111' }}>Aucun résultat</h3>
      <p className="text-sm mb-6 max-w-xs mx-auto" style={{ color: '#6b7280' }}>
        {search ? `Aucune page ne correspond à "${search}".` : 'Aucune page ne correspond aux filtres sélectionnés.'}
      </p>
      <button
        onClick={onReset}
        className="inline-flex items-center gap-2 font-bold text-sm py-2.5 px-5 rounded-xl transition-all hover:opacity-80"
        style={{ background: 'rgba(124,58,237,0.08)', color: '#7c3aed', border: '1px solid rgba(124,58,237,0.2)' }}
      >
        <X className="w-4 h-4" />
        Réinitialiser les filtres
      </button>
    </div>
  )
}
