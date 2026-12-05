import { describe, expect, it } from 'vitest'
import { loginRedirectPath, safeNextPath } from './safe-next-path'

describe('loginRedirectPath', () => {
  it('transmet la page protégée demandée, encodée', () => {
    expect(loginRedirectPath('/dashboard/pages')).toBe('/login?next=%2Fdashboard%2Fpages')
    expect(loginRedirectPath('/dashboard/new?page_id=abc&x=1')).toBe(
      '/login?next=%2Fdashboard%2Fnew%3Fpage_id%3Dabc%26x%3D1'
    )
  })

  it("aller-retour : la valeur décodée par le login repasse safeNextPath à l'identique", () => {
    const target = '/dashboard/new?page_id=abc&x=1'
    const next = new URLSearchParams(loginRedirectPath(target).split('?')[1]).get('next')
    expect(safeNextPath(next)).toBe(target)
  })

  it('pas de paramètre pour le tableau de bord par défaut', () => {
    expect(loginRedirectPath('/dashboard')).toBe('/login')
  })

  it.each([['//evil.com/dashboard'], ['/admin'], ['https://evil.com'], ['/\\evil.com']])(
    'ignore une cible non sûre %s',
    (input) => {
      expect(loginRedirectPath(input)).toBe('/login')
    }
  )
})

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
