/** @vitest-environment happy-dom */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const m = vi.hoisted(() => ({ reset: vi.fn(), resend: vi.fn(), signIn: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { resetPasswordForEmail: m.reset, resend: m.resend, signInWithPassword: m.signIn } }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/analytics', () => ({ track: { loginCompleted: vi.fn() } }))

import LoginPage from './page'
import { rememberPendingNext } from '@/lib/auth/pending-next'

const nextOf = (call: unknown[], key: 'redirectTo' | 'emailRedirectTo') => {
  const opts = (key === 'redirectTo' ? call[1] : (call[0] as { options: unknown }).options) as Record<string, string>
  const url = new URL(opts[key]!)
  return [url.pathname, url.searchParams.get('next')]
}

beforeEach(() => {
  // Node's own localStorage shadows the one of happy-dom.
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } })
  window.history.replaceState(null, '', '/login')
  m.reset.mockReset().mockResolvedValue({ error: null })
  m.resend.mockReset().mockResolvedValue({ error: null })
  m.signIn.mockReset().mockResolvedValue({ error: { code: 'email_not_confirmed', message: 'x' } })
})
afterEach(cleanup)

const typeEmail = () => fireEvent.change(screen.getByPlaceholderText('toi@exemple.com'), { target: { value: 'Lea@example.com' } })
async function resend() {
  typeEmail()
  fireEvent.submit(document.querySelector('form')!)
  fireEvent.click(await screen.findByRole('button', { name: /Renvoyer/ }))
  await waitFor(() => expect(m.resend).toHaveBeenCalled())
}

describe('LoginPage — email links', () => {
  it('forgotten password goes through the callback to the password page', async () => {
    render(<LoginPage />)
    typeEmail()
    fireEvent.click(screen.getByRole('button', { name: /Mot de passe oublié/ }))
    await waitFor(() => expect(m.reset).toHaveBeenCalled())
    expect(nextOf(m.reset.mock.calls[0]!, 'redirectTo')).toEqual(['/auth/callback', '/dashboard/settings/password'])
  })

  it('resent confirmation goes through the callback', async () => {
    render(<LoginPage />)
    await resend()
    expect(nextOf(m.resend.mock.calls[0]!, 'emailRedirectTo')).toEqual(['/auth/callback', '/dashboard'])
  })

  it('resent confirmation keeps the plan chosen at signup, for the same email only', async () => {
    rememberPendingNext('lea@example.com', '/pricing?autocheckout=pro&interval=annual&coupon=NOEL')
    render(<LoginPage />)
    await resend()
    expect(nextOf(m.resend.mock.calls[0]!, 'emailRedirectTo')[1]).toBe('/pricing?autocheckout=pro&interval=annual&coupon=NOEL')

    m.resend.mockClear()
    cleanup()
    rememberPendingNext('someone@else.com', '/pricing?autocheckout=agency')
    render(<LoginPage />)
    await resend()
    expect(nextOf(m.resend.mock.calls[0]!, 'emailRedirectTo')[1]).toBe('/dashboard')
  })

  it('explains an expired link', () => {
    window.history.replaceState(null, '', '/login?error=recovery')
    render(<LoginPage />)
    expect(screen.getByRole('alert').textContent).toMatch(/lien .*expiré/)
  })
})
