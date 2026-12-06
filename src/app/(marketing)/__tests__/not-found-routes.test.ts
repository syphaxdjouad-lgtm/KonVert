import { describe, expect, it } from 'vitest'
import * as blogPage from '../blog/[slug]/page'
import * as templatePage from '../templates/[id]/page'
import { TEMPLATES_MAP } from '../templates/[id]/data'

// Audit QA 06/12 (B3): unknown slugs answered 200 "introuvable".
describe('marketing dynamic routes return real 404s', () => {
  it('blog only serves prerendered slugs', () => {
    expect(blogPage.dynamicParams).toBe(false)
    const slugs = blogPage.generateStaticParams().map((p) => p.slug)
    expect(slugs).not.toContain('rss.xml')
  })

  it('templates detail only serves known ids', () => {
    expect(templatePage.dynamicParams).toBe(false)
    expect(templatePage.generateStaticParams().map((p) => p.id).sort())
      .toEqual(Object.keys(TEMPLATES_MAP).sort())
  })

  it('templates detail calls notFound() for an unknown id', async () => {
    await expect(
      templatePage.default({ params: Promise.resolve({ id: 'zzz-nope' }) }),
    ).rejects.toMatchObject({ digest: expect.stringContaining('404') })
  })
})
