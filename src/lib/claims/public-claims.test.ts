import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

// Anti-regression guard for the public site: claims that were false or
// unverifiable (decision of 06/12/2026) must not come back.
// Scope: src/app, src/components and the public JSON-LD/email copy.
// src/lib/templates (demo product copy) and src/lib/blog are out of scope.

const ROOT = path.resolve(__dirname, '../../..')
const SCAN_DIRS = ['src/app', 'src/components', 'src/lib/schema', 'src/lib/email']
const EXTENSIONS = new Set(['.ts', '.tsx', '.txt', '.md', '.mdx', '.json'])

const BANNED = [
  'Shopify Partner',
  'coûtaient 5 000€/mois',
  "Personne d'autre ne fait ça",
  'le plus généreux du marché',
  'Plus longue que la moyenne du marché',
  'Enrichissement de leads',
  'disponibles dès J0',
  '< 0,15€',
  'SLA garanti',
  'RGPD Conforme',
  'Hébergé en France',
  '1M€ ARR',
  '10 000 boutiques',
  'Notre vision 2027',
  "Une équipe d'agents IA s'occupe de tout",
  'Studio NEXARA · 2024',
  'LUNAnCO',
  'basée en France',
  '(~85 %)',
  '3 792 €',
  'ouvert sous 2 semaines',
  'Réponse garantie sous 24h',
  'Réponse sous 24h',
  'Dashboard temps réel',
  'KPIs en temps réel',
  'testé sur 12 appareils',
  'Alertes automatiques si un KPI',
  '9h-19h',
  '9h–19h',
  'chat en direct',
  'Paris, France',
  'Tous les services fonctionnent normalement',
  'Livré en 5 jours',
  '100+ points techniques',
  'réduit de 40%',
  '+12 points en moyenne',
  '~30 s',
  'Sans question',
  'A/B Testing',
  '30 secondes',
  'hello@konvertpilot.com',
  'support@konvertpilot.com',
  'press@konvertpilot.com',
  'privacy@konvertpilot.com',
  'Rapports PDF automatiques',
  'rapports PDF automatiques',
  'Rapports PDF hebdomadaires',
  'rapport PDF brandé est généré et envoyé',
  'Envoi automatique mensuel',
  'envoyés automatiquement à tes clients',
  'ROAS par page',
  'Scroll depth, CVR',
  'CVR, ROAS',
  'Analytics de conversion',
  'analytics de conversion',
  'Sync automatique prix',
  'Synchronisation automatique des prix',
  'Prix synchronisés en temps réel',
  'sync automatique des produits',
  'import produits + variations',
  'Compatible toutes les versions de thèmes',
  'twitter.com/konvertapp',
  'Appel découverte 30 min offert',
  'taux de rebond',
] as const

// The A/B test screen still exists inside the logged-in dashboard (its entry
// link is hidden until published pages actually call /api/ab); only the public
// marketing surface must stop advertising it.
const ALLOWED_IN: Partial<Record<(typeof BANNED)[number], string[]>> = {
  'A/B Testing': ['src/app/(dashboard)/'],
}

function listFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === '__tests__') continue
      out.push(...listFiles(full))
    } else if (EXTENSIONS.has(path.extname(entry)) && !/\.(test|spec)\.tsx?$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

const FILES = SCAN_DIRS.flatMap((d) => listFiles(path.join(ROOT, d))).map((abs) => ({
  rel: path.relative(ROOT, abs).split(path.sep).join('/'),
  content: readFileSync(abs, 'utf8'),
}))

describe('public site claims', () => {
  it('scans a non-trivial set of files', () => {
    expect(FILES.length).toBeGreaterThan(50)
    expect(FILES.some((f) => f.rel === 'src/app/llms-full.txt/route.ts')).toBe(true)
  })

  it.each(BANNED)('never says "%s"', (phrase) => {
    const allowed = ALLOWED_IN[phrase] ?? []
    const offenders = FILES.filter(
      (f) => f.content.includes(phrase) && !allowed.some((prefix) => f.rel.startsWith(prefix)),
    ).map((f) => f.rel)
    expect(offenders).toEqual([])
  })
})
