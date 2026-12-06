'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft, Monitor, Smartphone, Tablet,
  Tag, ExternalLink, Sparkles, Check,
  ChevronRight, ArrowRight,
} from 'lucide-react'

import { TEMPLATES_MAP, RELATED, type TemplateDetail } from './data'


// ─── BROWSER PREVIEW ──────────────────────────────────────────────────────────

function FullPreview({ tpl }: { tpl: TemplateDetail }) {
  const [c1, c2, c3] = tpl.colors

  return (
    <div
      className="w-full rounded-2xl overflow-hidden"
      style={{ background: c3, border: '1.5px solid #e2e8f0', boxShadow: '0 8px 32px rgba(0,0,0,0.08)' }}
    >
      {/* Browser chrome */}
      <div className="h-10 flex items-center gap-2 px-4" style={{ background: 'rgba(0,0,0,0.06)' }}>
        <div className="flex gap-1.5">
          <div className="w-3 h-3 rounded-full bg-red-400 opacity-80" />
          <div className="w-3 h-3 rounded-full bg-yellow-400 opacity-80" />
          <div className="w-3 h-3 rounded-full bg-green-400 opacity-80" />
        </div>
        <div className="flex-1 mx-3 h-5 rounded-lg flex items-center px-3 gap-2" style={{ background: 'rgba(255,255,255,0.5)' }}>
          <div className="w-2.5 h-2.5 rounded-full" style={{ background: 'rgba(0,0,0,0.2)' }} />
          <div className="h-1.5 w-32 rounded-full" style={{ background: 'rgba(0,0,0,0.15)' }} />
        </div>
      </div>

      {/* Page content simulation */}
      <div className="p-8 space-y-6" style={{ minHeight: '480px', background: c3 }}>

        {/* Nav bar */}
        <div className="flex items-center justify-between mb-2">
          <div className="h-3 w-16 rounded-full" style={{ background: c1 }} />
          <div className="flex gap-2">
            <div className="h-2.5 w-10 rounded-full" style={{ background: `${c1}30` }} />
            <div className="h-2.5 w-10 rounded-full" style={{ background: `${c1}30` }} />
            <div className="h-7 w-20 rounded-lg" style={{ background: c2 }} />
          </div>
        </div>

        {/* Hero */}
        <div
          className="rounded-2xl p-8 relative overflow-hidden"
          style={{ background: c1, minHeight: '200px' }}
        >
          <div className="absolute inset-0 opacity-10" style={{ background: `radial-gradient(ellipse at 80% 20%, ${c2}, transparent)` }} />
          <div className="relative z-10 max-w-sm">
            <div className="h-3 w-24 rounded-full mb-3" style={{ background: 'rgba(255,255,255,0.4)' }} />
            <div className="h-5 w-4/5 rounded-full mb-2" style={{ background: 'rgba(255,255,255,0.8)' }} />
            <div className="h-5 w-3/5 rounded-full mb-3" style={{ background: 'rgba(255,255,255,0.7)' }} />
            <div className="h-3 w-full rounded-full mb-1.5" style={{ background: 'rgba(255,255,255,0.35)' }} />
            <div className="h-3 w-4/5 rounded-full mb-6" style={{ background: 'rgba(255,255,255,0.25)' }} />
            <div className="flex gap-3">
              <div className="h-9 w-28 rounded-xl" style={{ background: c2 }} />
              <div className="h-9 w-20 rounded-xl" style={{ background: 'rgba(255,255,255,0.15)' }} />
            </div>
          </div>
          {/* Decorative card right */}
          <div className="absolute right-8 top-8 w-40 rounded-xl p-4 hidden md:block" style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}>
            <div className="h-6 w-16 rounded mb-2" style={{ background: 'rgba(255,255,255,0.2)' }} />
            <div className="h-2 w-full rounded-full mb-1" style={{ background: 'rgba(255,255,255,0.15)' }} />
            <div className="h-2 w-3/4 rounded-full" style={{ background: 'rgba(255,255,255,0.1)' }} />
          </div>
        </div>

        {/* Features grid */}
        <div className="grid grid-cols-3 gap-4">
          {[80, 65, 90].map((w, i) => (
            <div
              key={i}
              className="rounded-xl p-4"
              style={{ background: `${c1}12`, border: `1px solid ${c1}20` }}
            >
              <div className="w-8 h-8 rounded-lg mb-3" style={{ background: `${c2}40` }} />
              <div className="h-2.5 rounded-full mb-2" style={{ background: `${c1}50`, width: `${w}%` }} />
              <div className="h-2 rounded-full mb-1" style={{ background: `${c1}25`, width: '90%' }} />
              <div className="h-2 rounded-full" style={{ background: `${c1}20`, width: '70%' }} />
            </div>
          ))}
        </div>

        {/* CTA block */}
        <div
          className="rounded-2xl p-6 text-center"
          style={{ background: `linear-gradient(135deg, ${c1}20, ${c2}15)`, border: `1px solid ${c1}25` }}
        >
          <div className="h-4 w-48 rounded-full mx-auto mb-3" style={{ background: `${c1}50` }} />
          <div className="h-3 w-64 rounded-full mx-auto mb-5" style={{ background: `${c1}25` }} />
          <div className="h-10 w-36 rounded-xl mx-auto" style={{ background: c2 }} />
        </div>
      </div>
    </div>
  )
}

// ─── RELATED CARD ─────────────────────────────────────────────────────────────

function RelatedCard({ id }: { id: string }) {
  const tpl = TEMPLATES_MAP[id]
  if (!tpl) return null

  return (
    <Link
      href={`/templates/${id}`}
      className="block rounded-2xl overflow-hidden transition-all duration-200"
      style={{ background: '#ffffff', border: '1.5px solid #e2e8f0' }}
    >
      {/* Mini preview */}
      <div className="p-3" style={{ background: '#f8fafc' }}>
        <div className="w-full rounded-lg overflow-hidden" style={{ background: tpl.colors[2], border: '1px solid rgba(0,0,0,0.06)' }}>
          <div className="h-5 flex items-center gap-1 px-2" style={{ background: 'rgba(0,0,0,0.08)' }}>
            <div className="w-1.5 h-1.5 rounded-full bg-red-400 opacity-70" />
            <div className="w-1.5 h-1.5 rounded-full bg-yellow-400 opacity-70" />
            <div className="w-1.5 h-1.5 rounded-full bg-green-400 opacity-70" />
          </div>
          <div className="p-2.5 space-y-1.5">
            <div className="h-10 rounded-lg" style={{ background: tpl.colors[0] }} />
            <div className="grid grid-cols-3 gap-1">
              {[0,1,2].map(i => (
                <div key={i} className="h-6 rounded-md" style={{ background: `${tpl.colors[0]}18`, border: `1px solid ${tpl.colors[0]}20` }} />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Info */}
      <div className="px-4 pb-4 pt-2">
        <div className="flex items-center justify-between mb-1">
          <div className="font-black text-[14px]" style={{ color: '#0f172a' }}>{tpl.name}</div>
        </div>
        <div className="text-[11px] font-medium" style={{ color: '#94a3b8' }}>
          {tpl.category} · {tpl.style}
        </div>
      </div>
    </Link>
  )
}

// ─── PAGE ─────────────────────────────────────────────────────────────────────

export default function TemplateDetailClient({ id }: { id: string }) {

  const tpl     = TEMPLATES_MAP[id]
  const related = (RELATED[id] ?? Object.keys(TEMPLATES_MAP).filter(k => k !== id).slice(0, 3))

  const [deviceTab, setDeviceTab] = useState<'desktop' | 'tablet' | 'mobile'>('desktop')

  if (!tpl) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center" style={{ background: '#f8fafc' }}>
        <div className="text-5xl mb-4">🔍</div>
        <h2 className="text-2xl font-black mb-2" style={{ color: '#0f172a' }}>Template introuvable</h2>
        <p className="text-[14px] mb-6" style={{ color: '#64748b' }}>Cet identifiant ne correspond à aucun template disponible.</p>
        <Link
          href="/templates"
          className="flex items-center gap-2 font-bold text-[14px] px-5 py-3 rounded-xl"
          style={{ background: '#7c3aed', color: '#fff' }}
        >
          <ArrowLeft className="w-4 h-4" />
          Retour aux templates
        </Link>
      </div>
    )
  }

  const badgeStyle: Record<string, { bg: string; color: string }> = {
    'Populaire':  { bg: '#7c3aed', color: '#fff' },
    'Trending':   { bg: '#06b6d4', color: '#fff' },
    'Nouveau':    { bg: '#10b981', color: '#fff' },
    'Chaud':      { bg: '#ef4444', color: '#fff' },
    'Top':        { bg: '#f59e0b', color: '#fff' },
    'Saisonnier': { bg: '#8b5cf6', color: '#fff' },
  }
  const bs = tpl.badge ? badgeStyle[tpl.badge] : null

  return (
    <div className="min-h-screen" style={{ background: '#f8fafc' }}>

      {/* NAV */}
      <nav
        className="sticky top-0 z-50 border-b"
        style={{ background: 'rgba(255,255,255,0.95)', backdropFilter: 'blur(12px)', borderColor: '#e2e8f0' }}
      >
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/templates"
              className="flex items-center gap-1.5 text-[13px] font-semibold transition-colors"
              style={{ color: '#64748b' }}
            >
              <ArrowLeft className="w-4 h-4" />
              Templates
            </Link>
            <ChevronRight className="w-3.5 h-3.5" style={{ color: '#cbd5e1' }} />
            <span className="text-[13px] font-black" style={{ color: '#0f172a' }}>{tpl.name}</span>
          </div>
          <Link
            href="/login"
            className="text-[13px] font-bold"
            style={{ color: '#64748b' }}
          >
            Se connecter
          </Link>
        </div>
      </nav>

      {/* MAIN CONTENT */}
      <div className="max-w-7xl mx-auto px-6 py-10">

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

          {/* LEFT — Preview (2/3) */}
          <div className="lg:col-span-2 space-y-6">

            {/* Breadcrumb + title */}
            <div>
              <div className="flex items-center gap-3 flex-wrap mb-4">
                <h1 className="text-3xl font-black tracking-tight" style={{ color: '#0f172a', letterSpacing: '-0.02em' }}>
                  {tpl.name}
                </h1>
                {tpl.badge && bs && (
                  <span className="text-[12px] font-black px-3 py-1 rounded-full" style={{ background: bs.bg, color: bs.color }}>
                    {tpl.isHot ? '🔥 ' : ''}{tpl.badge}
                  </span>
                )}
                <span
                  className="text-[12px] font-bold px-3 py-1 rounded-full"
                  style={{ background: '#f3f0ff', color: '#7c3aed' }}
                >
                  {tpl.category}
                </span>
              </div>
              <p className="text-[15px] leading-relaxed" style={{ color: '#64748b' }}>
                {tpl.longDesc}
              </p>
            </div>

            {/* Device tabs */}
            <div className="flex items-center gap-2">
              {([
                { id: 'desktop', label: 'Desktop', icon: Monitor },
                { id: 'tablet',  label: 'Tablette', icon: Tablet },
                { id: 'mobile',  label: 'Mobile',   icon: Smartphone },
              ] as const).map(({ id: dId, label, icon: Icon }) => (
                <button
                  key={dId}
                  onClick={() => setDeviceTab(dId)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-[13px] font-semibold transition-all"
                  style={deviceTab === dId
                    ? { background: '#0f172a', color: '#fff' }
                    : { background: '#ffffff', color: '#64748b', border: '1px solid #e2e8f0' }
                  }
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>

            {/* Preview */}
            <div
              className="transition-all duration-300"
              style={deviceTab === 'mobile' ? { maxWidth: '375px', margin: '0 auto' } : deviceTab === 'tablet' ? { maxWidth: '768px', margin: '0 auto' } : {}}
            >
              <FullPreview tpl={tpl} />
            </div>

            {/* Tags */}
            <div className="flex flex-wrap gap-2">
              {tpl.tags.map(tag => (
                <span
                  key={tag}
                  className="flex items-center gap-1 text-[12px] font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                  style={{ background: '#f1f5f9', color: '#64748b' }}
                >
                  <Tag className="w-3 h-3" />
                  {tag}
                </span>
              ))}
            </div>
          </div>

          {/* RIGHT — Panel (1/3) */}
          <div className="space-y-5">

            {/* Main CTA card */}
            <div
              className="rounded-2xl overflow-hidden"
              style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', boxShadow: '0 4px 16px rgba(0,0,0,0.06)' }}
            >
              {/* Color strip */}
              <div
                className="h-2"
                style={{ background: `linear-gradient(90deg, ${tpl.colors[0]}, ${tpl.colors[1]})` }}
              />

              <div className="p-6">
                {/* Stats */}
                <div className="space-y-2 mb-6">
                  {tpl.stats.map(({ label, value }) => (
                    <div key={label} className="flex items-center justify-between py-2 border-b" style={{ borderColor: '#f1f5f9' }}>
                      <span className="text-[12px] font-medium" style={{ color: '#94a3b8' }}>{label}</span>
                      <span className="text-[13px] font-bold" style={{ color: '#0f172a' }}>{value}</span>
                    </div>
                  ))}
                </div>

                {/* Use button */}
                <Link
                  href={`/dashboard/new?template=${tpl.id}`}
                  className="w-full flex items-center justify-center gap-2 font-black text-[15px] py-4 rounded-2xl transition-all mb-3"
                  style={{
                    background: 'linear-gradient(135deg, #7c3aed, #6d28d9)',
                    color: '#fff',
                    boxShadow: '0 4px 16px rgba(124,58,237,0.35)',
                  }}
                >
                  <Sparkles className="w-5 h-5" />
                  Utiliser ce template
                </Link>

                {/* Preview full */}
                <button
                  className="w-full flex items-center justify-center gap-2 font-semibold text-[13px] py-3 rounded-xl transition-all"
                  style={{ background: '#f8fafc', color: '#64748b', border: '1px solid #e2e8f0' }}
                >
                  <ExternalLink className="w-4 h-4" />
                  Aperçu plein écran
                </button>

                <p className="text-[11px] text-center mt-3" style={{ color: '#94a3b8' }}>
                  Personnalisé en moins d’une minute avec l&apos;IA
                </p>
              </div>
            </div>

            {/* Details card */}
            <div
              className="rounded-2xl p-5"
              style={{ background: '#ffffff', border: '1px solid #e2e8f0' }}
            >
              <div className="text-[11px] font-black tracking-widest mb-4" style={{ color: '#94a3b8' }}>INFORMATIONS</div>

              <div className="space-y-3">
                <div>
                  <div className="text-[11px] font-bold mb-2" style={{ color: '#94a3b8' }}>INDUSTRIES</div>
                  <div className="flex flex-wrap gap-1.5">
                    {tpl.industries.map(ind => (
                      <span
                        key={ind}
                        className="text-[11px] font-semibold px-2.5 py-1 rounded-lg"
                        style={{ background: '#f3f0ff', color: '#7c3aed' }}
                      >
                        {ind}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold mb-2" style={{ color: '#94a3b8' }}>DEVICES</div>
                  <div className="flex flex-wrap gap-1.5">
                    {tpl.devices.map(d => (
                      <span
                        key={d}
                        className="flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg"
                        style={{ background: '#f0fdf4', color: '#16a34a' }}
                      >
                        <Check className="w-3 h-3" />
                        {d}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold mb-2" style={{ color: '#94a3b8' }}>COULEURS</div>
                  <div className="flex items-center gap-2">
                    {tpl.colors.map((c, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <div
                          className="w-5 h-5 rounded-full border"
                          style={{ background: c, borderColor: 'rgba(0,0,0,0.1)' }}
                        />
                        <span className="text-[10px] font-mono" style={{ color: '#94a3b8' }}>{c}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RELATED */}
        <div className="mt-16">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-black" style={{ color: '#0f172a' }}>Templates similaires</h2>
            <Link
              href="/templates"
              className="flex items-center gap-1.5 text-[13px] font-semibold"
              style={{ color: '#7c3aed' }}
            >
              Voir tout
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {related.map(relId => (
              <RelatedCard key={relId} id={relId} />
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
