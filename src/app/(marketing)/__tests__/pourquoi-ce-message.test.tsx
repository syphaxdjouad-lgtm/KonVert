import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import Page, { metadata } from '../pourquoi-ce-message/page'
import sitemap from '../../sitemap'

// GDPR art. 14 notice linked from every prospecting message signature.
// Each assertion below is a mandatory item of the notice: removing one
// makes the outreach non-compliant, so the test must fail.

const html = renderToStaticMarkup(<Page />)
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#x27;|&apos;/g, "'")
  .replace(/&quot;/g, '"')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')

describe('/pourquoi-ce-message (GDPR art. 14 notice)', () => {
  it.each([
    ['controller', 'LUNA CORPORATION LTD'],
    ['controller address', '71-75 Shelton Street, Covent Garden, London WC2H 9JQ, Royaume-Uni'],
    ['company number', '16526908'],
    ['contact address', 'contact@konvertpilot.com'],
    ['products concerned', 'AUDITSHOP'],
    ['products concerned', 'KONVERT'],
    ['purpose', 'prospection commerciale'],
    ['legal basis', 'intérêt légitime'],
    ['data categories', 'nom de la boutique'],
    ['source of the data', 'site public de votre boutique'],
    ['recipients', "service d'envoi"],
    ['transfers', 'décision d\'adéquation'],
    ['retention', '12 mois après le dernier échange sans réponse, 3 ans maximum'],
    ['opposition list retention', "liste d'opposition"],
    ['right of access', "droit d'accès"],
    ['right of rectification', 'rectification'],
    ['right of erasure', 'effacement'],
    ['right to object', 'opposition'],
    ['complaint to the CNIL', 'CNIL'],
    ['how to object', 'STOP'],
    ['processing delay', 'un mois'],
    ['other channels', 'Instagram'],
    ['other channels', 'LinkedIn'],
    ['automated decisions', 'décision automatisée'],
    ['last update', '9 décembre 2026'],
  ])('mentions the %s ("%s")', (_label, text) => {
    expect(html).toContain(text)
  })

  it('addresses the reader formally (vous), not tu', () => {
    expect(html).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i)
  })

  it('never names a person or a personal mailbox', () => {
    expect(html).not.toMatch(/gmail|hotmail|syphax|djouad/i)
  })

  it('is indexable and has its own canonical', () => {
    expect(metadata.robots).toBeUndefined()
    expect(metadata.alternates?.canonical).toBe('/pourquoi-ce-message')
  })

  it('carries no sales pitch (no signup or pricing link)', () => {
    const raw = renderToStaticMarkup(<Page />)
    expect(raw).not.toMatch(/href="\/(essai|signup|pricing)/)
  })

  it('is listed in the sitemap', () => {
    const paths = sitemap().map((e) => new URL(e.url).pathname)
    expect(paths).toContain('/pourquoi-ce-message')
  })

  it('is linked from the footer next to Confidentialité', () => {
    const footer = readFileSync(
      path.resolve(__dirname, '../../../components/marketing/Footer.tsx'),
      'utf8',
    )
    expect(footer).toMatch(/'\/legal\/privacy' \},\s*\n\s*\{ label: 'Pourquoi ce message \?', *href: '\/pourquoi-ce-message' \}/)
  })
})

describe('promotional overlays stay off the notice', () => {
  it('StickyMobileCTA renders nothing on /pourquoi-ce-message', async () => {
    vi.resetModules()
    vi.doMock('next/navigation', () => ({ usePathname: () => '/pourquoi-ce-message' }))
    const { default: StickyMobileCTA } = await import('@/components/marketing/StickyMobileCTA')
    expect(renderToStaticMarkup(<StickyMobileCTA />)).toBe('')
    vi.doUnmock('next/navigation')
  })

  it('ExitIntentPopup excludes /pourquoi-ce-message', () => {
    const src = readFileSync(
      path.resolve(__dirname, '../../../components/marketing/ExitIntentPopup.tsx'),
      'utf8',
    )
    expect(src).toMatch(/EXCLUDED_PATHS = \[[^\]]*'\/pourquoi-ce-message'/)
  })
})
