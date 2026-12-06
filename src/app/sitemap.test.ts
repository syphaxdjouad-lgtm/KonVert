import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import sitemap from './sitemap'

const entries = sitemap()
const paths = entries.map((e) => new URL(e.url).pathname)

describe('sitemap', () => {
  it('lists the legal and secondary public pages', () => {
    for (const p of ['/legal/cgu', '/legal/cgv', '/legal/privacy', '/legal/mentions', '/legal/cookies',
      '/docs', '/api-docs', '/status', '/affiliate']) {
      expect(paths).toContain(p)
    }
  })

  it('has no duplicate URL', () => {
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('only lists static pages that exist in the marketing app', () => {
    for (const p of paths) {
      if (p === '/' || p.startsWith('/blog/')) continue
      const file = path.join(process.cwd(), 'src/app/(marketing)', p, 'page.tsx')
      expect(existsSync(file), p).toBe(true)
    }
  })

  it('does not stamp the same build date on every page', () => {
    const dated = entries.filter((e) => e.lastModified !== undefined)
    const stamps = new Set(dated.map((e) => new Date(e.lastModified as string | Date).toISOString().slice(0, 10)))
    // Only blog articles carry a date (their own updatedISO).
    expect(dated.every((e) => new URL(e.url).pathname.startsWith('/blog/'))).toBe(true)
    expect(stamps.size).toBeGreaterThan(0)
  })
})
