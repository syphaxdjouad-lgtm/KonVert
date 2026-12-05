import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = { name: string | null; welcome_sent_at: string | null }

const m = vi.hoisted(() => ({
  row: null as null | { name: string | null; welcome_sent_at: string | null },
  missingColumn: false,
  sendEmail: vi.fn(async (..._args: unknown[]) => ({})),
}))

// Faux client : update conditionnel `is('welcome_sent_at', null)` simulé sur m.row.
vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: () => ({
      update: (patch: Partial<Row>) => {
        const filters: Array<[string, unknown]> = []
        const run = () => {
          if (m.missingColumn) return { data: null, error: { code: '42703', message: 'column "welcome_sent_at" does not exist' } }
          const row = m.row
          const ok = !!row && filters.every(([col, val]) => col === 'id' || (row as Record<string, unknown>)[col] === val)
          if (ok && row) Object.assign(row, patch)
          return { data: ok && row ? [{ name: row.name }] : [], error: null }
        }
        const chain = {
          eq: (col: string, val: unknown) => { filters.push([col, val]); return chain },
          is: (col: string, val: unknown) => { filters.push([col, val]); return chain },
          select: async () => run(),
          then: (res: (v: unknown) => unknown) => Promise.resolve(run()).then(res),
        }
        return chain
      },
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: m.row ? { name: m.row.name } : null, error: null }) }),
      }),
    }),
  },
}))
vi.mock('@/lib/email', () => ({ sendEmail: m.sendEmail }))

import { sendWelcomeOnce } from './welcome'

beforeEach(() => {
  m.row = { name: '<b>Alice</b>', welcome_sent_at: null }
  m.missingColumn = false
  m.sendEmail.mockReset()
  m.sendEmail.mockResolvedValue({})
})

describe('sendWelcomeOnce', () => {
  it('sends once to the account email with the escaped profile name', async () => {
    expect(await sendWelcomeOnce('u1', 'owner@example.com')).toBe('sent')
    expect(await sendWelcomeOnce('u1', 'owner@example.com')).toBe('skipped')
    expect(m.sendEmail).toHaveBeenCalledTimes(1)
    const arg = m.sendEmail.mock.calls[0]![0] as { to: string; html: string }
    expect(arg.to).toBe('owner@example.com')
    expect(arg.html).toContain('&lt;b&gt;Alice&lt;/b&gt;')
    expect(m.row?.welcome_sent_at).not.toBeNull()
  })

  it('releases the marker when sending fails so a later call can retry', async () => {
    m.sendEmail.mockRejectedValueOnce(new Error('resend down'))
    expect(await sendWelcomeOnce('u1', 'owner@example.com')).toBe('failed')
    expect(m.row?.welcome_sent_at).toBeNull()
    expect(await sendWelcomeOnce('u1', 'owner@example.com')).toBe('sent')
  })

  it('still sends when the marker column does not exist yet', async () => {
    m.missingColumn = true
    expect(await sendWelcomeOnce('u1', 'owner@example.com')).toBe('sent')
    expect(m.sendEmail).toHaveBeenCalledTimes(1)
  })
})
