import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { TEMPLATE_COUNT } from '../count'
import { TEMPLATES, TEMPLATE_COUNT as REGISTRY_COUNT } from '../index'

describe('TEMPLATE_COUNT', () => {
  it('equals the size of the template registry', () => {
    expect(TEMPLATE_COUNT).toBe(TEMPLATES.length)
    expect(REGISTRY_COUNT).toBe(TEMPLATES.length)
  })

  // The gallery array lives in a 'use client' page and can't be imported here,
  // so read its top-level `id:` entries from the source.
  it('lists exactly the registry templates in the /templates gallery', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'src/app/(marketing)/templates/page.tsx'),
      'utf8',
    )
    const start = src.indexOf('const TEMPLATES = [')
    expect(start).toBeGreaterThan(-1)
    const end = src.indexOf('\n]', start)
    const ids = [...src.slice(start, end).matchAll(/^ {4}id: '([^']+)'/gm)]
      .map((m) => m[1])
      .sort()
    expect(ids).toEqual(TEMPLATES.map((t) => t.id).sort())
  })
})
