import { describe, it, expect } from 'vitest'
import { buildPageJsonContent } from './json-content'
import { hydrateFromPage } from '@/components/editor/store'
import type { LandingPageData } from '@/types'

const landing = {
  headline: 'H', subtitle: 'S', benefits: [], faq: [], cta: 'C', urgency: '', product_name: 'P',
  features: [{ title: 'f', description: 'd' }],
  testimonials: [{ name: 'a', text: 'b', rating: 5 }],
} as unknown as LandingPageData

describe('buildPageJsonContent — sections masquées (bug prod 04/12)', () => {
  it('conserve _editor_state : une section masquée le reste après rechargement', () => {
    const editorJson = {
      ...landing,
      _template_slug: 'etec-blue',
      _editor_state: {
        sectionOrder: [
          { id: '1', key: 'features', visible: false },
          { id: '2', key: 'testimonials', visible: false },
        ],
        visualSettings: {},
        globalStyles: {},
      },
    }
    const saved = buildPageJsonContent({ editorJson, landingData: landing, templateSlug: 'etec-blue' })
    const reloaded = hydrateFromPage(saved as unknown as Parameters<typeof hydrateFromPage>[0])
    expect(reloaded.sectionOrder.map(s => s.visible)).toEqual([false, false])
  })

  it('sans jsonForDb : retombe sur landingData + slug', () => {
    const saved = buildPageJsonContent({ landingData: landing, templateSlug: 'etec-solo', soloAccent: '#123456' })
    expect(saved._template_slug).toBe('etec-solo')
    expect(saved._solo_accent).toBe('#123456')
    expect(saved._editor_state).toBeUndefined()
  })
})
