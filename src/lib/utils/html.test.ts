import { describe, it, expect } from 'vitest'
import { escapeHtml, escapeAttr, decodeHtmlEntities } from './html'

describe('decodeHtmlEntities', () => {
  it('decodes the common entities', () => {
    expect(decodeHtmlEntities('&amp; &lt; &gt; &quot; &#39; &#x27;')).toBe('& < > " \' \'')
  })

  it('decodes single-escaped titles', () => {
    expect(decodeHtmlEntities('Men&#39;s Watch')).toBe("Men's Watch")
  })

  it('decodes double-escaped titles', () => {
    expect(decodeHtmlEntities('Pince pour l&amp;#39;oreille')).toBe("Pince pour l'oreille")
  })

  it('stops after 3 passes', () => {
    expect(decodeHtmlEntities('&amp;amp;amp;amp;lt;')).toBe('&amp;lt;')
  })

  it('leaves plain text and unknown entities untouched', () => {
    expect(decodeHtmlEntities('Marshall & sons &nbsp;')).toBe('Marshall & sons &nbsp;')
  })
})

describe('escapeHtml', () => {
  it('escapes &, <, >, "', () => {
    expect(escapeHtml('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;')
  })

  it('does not escape single quotes', () => {
    expect(escapeHtml("it's a test")).toBe("it's a test")
  })
})

describe('escapeAttr', () => {
  it('escapes double quotes (breaks out of src="...")', () => {
    expect(escapeAttr('https://evil.com/x.jpg" onerror="alert(1)')).toBe(
      'https://evil.com/x.jpg&quot; onerror=&quot;alert(1)'
    )
  })

  it('escapes single quotes too (defense for single-quoted attrs)', () => {
    expect(escapeAttr("https://evil.com/x.jpg' onerror='alert(1)")).toBe(
      'https://evil.com/x.jpg&#39; onerror=&#39;alert(1)'
    )
  })

  it('escapes angle brackets and ampersands like escapeHtml', () => {
    expect(escapeAttr('<script>&</script>')).toBe('&lt;script&gt;&amp;&lt;/script&gt;')
  })

  it('leaves a clean URL untouched', () => {
    const url = 'https://images.unsplash.com/photo-123?w=800&q=80'
    // & est légitimement présent dans une query string — reste échappé en &amp;
    // (cohérent avec un attribut HTML valide, le navigateur le dé-échappe à l'affichage)
    expect(escapeAttr(url)).toBe('https://images.unsplash.com/photo-123?w=800&amp;q=80')
  })
})
