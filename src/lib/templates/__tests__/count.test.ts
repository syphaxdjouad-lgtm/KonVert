import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { TEMPLATE_COUNT } from '../count'

// The gallery array lives in a 'use client' page and can't be imported here,
// so count its top-level `id:` entries from the source.
describe('TEMPLATE_COUNT', () => {
  it('matches the number of templates in the /templates gallery', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'src/app/(marketing)/templates/page.tsx'),
      'utf8',
    )
    const start = src.indexOf('const TEMPLATES = [')
    expect(start).toBeGreaterThan(-1)
    const end = src.indexOf('\n]', start)
    const ids = src.slice(start, end).match(/^ {4}id: '/gm) ?? []
    expect(ids.length).toBe(TEMPLATE_COUNT)
  })
})
