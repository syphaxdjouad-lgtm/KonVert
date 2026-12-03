import { describe, expect, it } from 'vitest'
import { safeNextPath } from './safe-next-path'

describe('safeNextPath', () => {
  it.each([
    ['/dashboard/store-builder', '/dashboard/store-builder'],
    ['/dashboard', '/dashboard'],
    ['/dashboard?tab=x', '/dashboard?tab=x'],
  ])('accepte le chemin interne %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected)
  })

  it.each([
    [null],
    [''],
    ['https://evil.com/dashboard'],
    ['//evil.com/dashboard'],
    ['/\\evil.com'],
    ['/\t/evil.com'],
    ['javascript:alert(1)'],
    ['/admin'],
    ['/dashboardx'],
  ])('rejette %s et renvoie /dashboard', (input) => {
    expect(safeNextPath(input)).toBe('/dashboard')
  })
})
