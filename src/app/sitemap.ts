import { MetadataRoute } from 'next'
import { allArticles } from '@/lib/blog'

// Trim défensif : si la var Vercel a un \n ou un espace en suffixe (déjà vu en prod),
// le sitemap se retrouve avec des URLs cassées que Google ignore.
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://konvertpilot.com').trim()

type Freq = NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>

// No lastModified on static pages: we have no reliable content date for them,
// and stamping the build date on every URL tells crawlers nothing (audit QA 06/12, M8).
const STATIC_PAGES: ReadonlyArray<[path: string, changeFrequency: Freq, priority: number]> = [
  ['',              'weekly',  1],
  ['/features',     'monthly', 0.9],
  ['/pricing',      'monthly', 0.9],
  ['/templates',    'monthly', 0.85],
  ['/essai',        'monthly', 0.85],
  ['/blog',         'weekly',  0.9],
  ['/services',     'monthly', 0.7],
  ['/agence',       'monthly', 0.7],
  ['/about',        'yearly',  0.6],
  ['/contact',      'yearly',  0.6],
  ['/integrations', 'monthly', 0.6],
  ['/affiliate',    'monthly', 0.5],
  ['/changelog',    'monthly', 0.4],
  ['/docs',         'monthly', 0.4],
  ['/api-docs',     'monthly', 0.3],
  ['/status',       'monthly', 0.3],
  ['/legal/cgu',      'yearly', 0.2],
  ['/legal/cgv',      'yearly', 0.2],
  ['/legal/privacy',  'yearly', 0.2],
  ['/legal/mentions', 'yearly', 0.2],
  ['/legal/cookies',  'yearly', 0.2],
  ['/pourquoi-ce-message', 'yearly', 0.2],
]

export default function sitemap(): MetadataRoute.Sitemap {
  const staticRoutes: MetadataRoute.Sitemap = STATIC_PAGES.map(([path, changeFrequency, priority]) => ({
    url: `${APP_URL}${path}`,
    changeFrequency,
    priority,
  }))

  const blogRoutes: MetadataRoute.Sitemap = allArticles.map((article) => ({
    url: `${APP_URL}/blog/${article.slug}`,
    lastModified: new Date(article.updatedISO),
    changeFrequency: 'monthly' as const,
    priority: 0.8,
  }))

  return [...staticRoutes, ...blogRoutes]
}
