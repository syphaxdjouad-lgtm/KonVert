/** @vitest-environment happy-dom */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup, waitFor, screen, fireEvent } from '@testing-library/react'

const m = vi.hoisted(() => ({ push: vi.fn(), fetch: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push }) }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/analytics', () => ({ track: { planSelected: vi.fn(), checkoutStarted: vi.fn() } }))
vi.mock('@/lib/tracking/pixels', () => ({ pixels: { initiateCheckout: vi.fn() } }))

import * as pricing from './PricingHeroAndPlans'

const Pricing = pricing.default
const body = () => JSON.parse(m.fetch.mock.calls[0]![1].body as string)

beforeEach(() => {
  m.push.mockReset()
  m.fetch.mockReset().mockResolvedValue(new Response('{"error":"x"}', { status: 401, headers: { 'content-type': 'application/json' } }))
  vi.stubGlobal('fetch', m.fetch)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('PricingHeroAndPlans — checkout resumed after email confirmation', () => {
  it('keeps the annual interval and the coupon', async () => {
    window.history.replaceState(null, '', '/pricing?autocheckout=pro&interval=annual&coupon=NOEL')
    render(<Pricing storeBuilder={null} />)
    await waitFor(() => expect(m.fetch).toHaveBeenCalled())
    expect(body()).toEqual({ plan: 'pro', interval: 'annual', coupon: 'NOEL' })
    // Session lost meanwhile: the choice also survives the detour by signup.
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/signup?plan=pro&interval=annual&coupon=NOEL'))
  })

  it('monthly without coupon stays monthly', async () => {
    window.history.replaceState(null, '', '/pricing?autocheckout=starter&interval=monthly')
    render(<Pricing storeBuilder={null} />)
    await waitFor(() => expect(m.fetch).toHaveBeenCalled())
    expect(body()).toEqual({ plan: 'starter', interval: 'monthly' })
  })

  it('a click uses the toggle', async () => {
    window.history.replaceState(null, '', '/pricing')
    render(<Pricing storeBuilder={null} />)
    fireEvent.click(screen.getByRole('button', { name: /^Annuel/ }))
    const cta = screen.getAllByRole('button').find(b => /pro/i.test(b.textContent ?? ''))!
    fireEvent.click(cta)
    await waitFor(() => expect(m.fetch).toHaveBeenCalled())
    expect(body()).toMatchObject({ plan: 'pro', interval: 'annual' })
  })
})
