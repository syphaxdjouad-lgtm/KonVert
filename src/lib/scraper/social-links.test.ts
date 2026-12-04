import { describe, it, expect } from 'vitest'
import { extractSocialLinks, sanitizeSocialLinks } from './social-links'
import { renderCommunityCallout } from '@/lib/templates/sections'
import type { LandingPageData } from '@/types'

describe('extractSocialLinks', () => {
  it('trouve les profils Instagram et TikTok réels du HTML', () => {
    const html = '<a href="https://www.instagram.com/allbirds/">IG</a> <a href="https://www.tiktok.com/@allbirds">TT</a>'
    expect(extractSocialLinks(html)).toEqual(['https://www.instagram.com/allbirds/', 'https://www.tiktok.com/@allbirds'])
  })
  it('ignore les liens de partage / posts et les autres domaines', () => {
    expect(extractSocialLinks('https://www.instagram.com/p/Cx123/ https://instagram.com/explore https://evil.com/instagram.com/x')).toEqual([])
  })
  it('sanitizeSocialLinks rejette javascript: et réécrit en URL canonique (sans injection d\'attribut)', () => {
    expect(sanitizeSocialLinks(['javascript:alert(1)'])).toEqual([])
    expect(sanitizeSocialLinks(['https://www.instagram.com/brand/" onmouseover="x'])).toEqual(['https://www.instagram.com/brand/'])
  })
})

const base: LandingPageData = {
  headline: 'h', subtitle: '', benefits: [], faq: [], cta: '', urgency: '', product_name: 'p', language: 'fr',
  community_callout: { title: 'Rejoignez-nous', description: 'Suivez la marque', cta: 'Suivre' },
}

describe('renderCommunityCallout', () => {
  it('masquée sans lien social réel', () => {
    expect(renderCommunityCallout(base)).toBe('')
  })
  it('affichée avec de vrais liens cliquables', () => {
    const html = renderCommunityCallout({ ...base, social_links: ['https://www.instagram.com/allbirds/'] })
    expect(html).toContain('href="https://www.instagram.com/allbirds/"')
    expect(html).not.toContain('TikTok')
  })
})
