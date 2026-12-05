import { describe, it, expect, vi } from 'vitest'

vi.stubEnv('ENCRYPTION_KEY', 'test-secret-key-for-email-escape-tests-32chars')

import { escapeHtml, escapeDecoded, plainText } from './escape'
import {
  emailWelcome,
  emailDay1,
  emailDay14,
  emailStoreBuilderAudit,
} from './templates'
import {
  emailPreviewDelivery,
  emailPreviewDay3,
  emailPreviewDay5,
} from './preview-templates'

const PAYLOAD = '<a href="https://evil.example">x</a><img src=x onerror=1>'

describe('escapeHtml', () => {
  it('escapes & < > " and \'', () => {
    expect(escapeHtml(`a&b<c>"d'`)).toBe('a&amp;b&lt;c&gt;&quot;d&#39;')
  })
  it('handles null/undefined', () => {
    expect(escapeHtml(null)).toBe('')
    expect(escapeHtml(undefined)).toBe('')
  })
})

describe('escapeDecoded', () => {
  it('does not double-escape an already escaped title', () => {
    expect(escapeDecoded('Marshall &amp; sons')).toBe('Marshall &amp; sons')
    expect(escapeDecoded('<b>')).toBe('&lt;b&gt;')
  })
})

describe('plainText', () => {
  it('removes tags chars, newlines and decodes entities', () => {
    expect(plainText('Bob\r\nBcc: x@y.z <b>')).toBe('Bob Bcc: x@y.z b')
    expect(plainText('Tom &amp; Jerry')).toBe('Tom & Jerry')
  })
  it('caps length', () => {
    expect(plainText('a'.repeat(500)).length).toBe(120)
  })
})

describe('account email templates', () => {
  it.each([
    ['emailWelcome', emailWelcome],
    ['emailDay1', emailDay1],
    ['emailDay14', emailDay14],
  ])('%s escapes the name in html and subject', (_label, fn) => {
    const { subject, html } = fn(PAYLOAD)
    expect(html).not.toContain('<a href="https://evil.example">')
    expect(html).not.toContain('<img src=x')
    expect(subject).not.toMatch(/[<>]/)
  })

  it('emailWelcome renders the escaped name', () => {
    expect(emailWelcome(PAYLOAD).html).toContain('&lt;a href=&quot;https://evil.example&quot;&gt;')
  })

  it('emailStoreBuilderAudit escapes name, domain and recommendations', () => {
    const { subject, html } = emailStoreBuilderAudit({
      name: PAYLOAD,
      shopDomain: '<script>x</script>.myshopify.com',
      checkpoint: 'j7',
      score: 42,
      band: 'orange',
      topRecommendations: [{ label: '<b>L</b>', recommendation: '<i>R</i>' } as never],
    })
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<b>L</b>')
    expect(html).not.toContain('<i>R</i>')
    expect(html).not.toContain('<img src=x')
    expect(subject).not.toMatch(/[<>]/)
  })
})

describe('preview email templates', () => {
  it('emailPreviewDelivery escapes name, product title and url', () => {
    const { subject, html } = emailPreviewDelivery(
      PAYLOAD,
      'https://konvertpilot.com/preview/1"><script>',
      '<script>alert(1)</script> &amp; co',
      'a@b.co',
    )
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; co')
    expect(subject).not.toMatch(/[<>]/)
    expect(subject).toContain('& co')
  })

  it('emailPreviewDay3 and Day5 escape the name', () => {
    const d3 = emailPreviewDay3(PAYLOAD, 'https://k.com/p', 'T', 'a@b.co')
    const d5 = emailPreviewDay5(PAYLOAD, 'https://k.com/p', 'a@b.co')
    for (const { subject, html } of [d3, d5]) {
      expect(html).not.toContain('<img src=x')
      expect(subject).not.toMatch(/[<>]/)
    }
  })
})
