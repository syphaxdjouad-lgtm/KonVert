import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, unknown> & { id: string }
const m = vi.hoisted(() => ({ rows: [] as unknown[], sendEmail: vi.fn(), captureMessage: vi.fn() }))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: m.captureMessage }))
vi.mock('@/lib/email', () => ({ sendEmail: m.sendEmail }))
vi.mock('@/lib/supabase/admin', () => {
  const from = () => {
    const filters: Array<(r: Row) => boolean> = []
    let max = 1000, sorted = false, patch: Record<string, unknown> | null = null
    const add = (f: (r: Row) => boolean) => { filters.push(f); return chain }
    const chain: Record<string, unknown> = {
      select: () => chain,
      update: (p: Record<string, unknown>) => { patch = p; return chain },
      eq: (c: string, v: unknown) => add(r => r[c] === v),
      gt: (c: string, v: string) => add(r => String(r[c]) > v),
      gte: (c: string, v: string) => add(r => String(r[c]) >= v),
      lte: (c: string, v: string) => add(r => String(r[c]) <= v),
      not: () => chain, or: () => chain, returns: () => chain,
      order: () => { sorted = true; return chain },
      limit: (n: number) => { max = n; return chain },
      then: (res: (v: unknown) => unknown) => {
        let hit = (m.rows as Row[]).filter(r => filters.every(f => f(r)))
        if (patch) { hit.forEach(r => Object.assign(r, patch)); return Promise.resolve({ error: null }).then(res) }
        if (sorted) hit = [...hit].sort((a, b) => a.id.localeCompare(b.id))
        return Promise.resolve({ data: structuredClone(hit.slice(0, max)), error: null }).then(res)
      },
    }
    return chain
  }
  return { supabaseAdmin: { from } }
})

import { GET as previewCron } from './preview-emails/route'
import { GET as trialCron } from './trial-emails/route'

const NOW = new Date('2026-12-23T09:00:00Z')
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString()
const id = (i: number) => `id-${String(i).padStart(5, '0')}`
const req = () => new NextRequest('http://localhost/api/cron/x', { headers: { authorization: 'Bearer s' } })

const preview = (i: number, days: number, sent: number[] = []): Row => ({
  id: id(i), email: `p${i}@example.com`, name: null, product_title: 'Lampe', emails_sent: sent,
  created_at: ago(days), expires_at: ago(days - 7), converted: false,
})
const trial = (i: number, days: number): Row => ({
  id: id(i), email: `u${i}@example.com`, name: null, plan: 'free', trial_started_at: ago(days), trial_emails_sent: [],
})

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  vi.stubEnv('CRON_SECRET', 's')
  m.rows = []
  m.sendEmail.mockReset().mockResolvedValue(undefined)
  m.captureMessage.mockReset()
})
afterEach(() => { vi.useRealTimers() })

describe('email crons', () => {
  it('preview: the last email is sent before the preview expires', async () => {
    m.rows = [preview(1, 6.5, [1, 3, 5])]
    await previewCron(req())
    expect(m.sendEmail).toHaveBeenCalledTimes(1)
    expect(m.sendEmail.mock.calls[0]![0].subject).toMatch(/24h/)
    await previewCron(req())
    expect(m.sendEmail).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['preview', previewCron, preview, 1.5],
    ['trial', trialCron, trial, 1.5],
  ] as const)('%s: nobody is left out beyond 500 rows', async (_label, cron, row, days) => {
    m.rows = Array.from({ length: 1201 }, (_, i) => row(i, days))
    const res = await (await cron(req())).json()
    expect(res.sent).toBe(1201)
    expect(new Set(m.sendEmail.mock.calls.map(c => c[0].to)).size).toBe(1201)
  })

  it('stops before the time limit and alerts', async () => {
    m.rows = [preview(1, 1.5), preview(2, 1.5), preview(3, 1.5)]
    m.sendEmail.mockImplementation(async () => { vi.setSystemTime(Date.now() + 40_000) })
    const res = await (await previewCron(req())).json()
    expect(res.sent).toBe(2)
    expect(m.captureMessage).toHaveBeenCalled()
  })
})
