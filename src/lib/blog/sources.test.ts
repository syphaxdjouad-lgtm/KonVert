import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { articlesPart1 } from './articles-part1'
import { articlesPart2 } from './articles-part2'

// Founder rule (06/12/2026): no statistic without a verifiable source on the
// blog. A block (paragraph, list, table, FAQ entry) that contains a percentage
// must carry an external source link, or follow a paragraph that does (a list
// introduced by a sourced sentence). Illustrative examples are allowed only
// inside a block explicitly marked data-exemple="illustratif".

const articles = [...articlesPart1, ...articlesPart2]

const PERCENT = /\d\s?%/
const SOURCE_LINK = /<a [^>]*href="https:\/\/[^"]+"/
const ILLUSTRATIVE = /data-exemple="illustratif"/

// Percentages that are conventions or arithmetic, not statistics.
const NON_STATISTICAL = [
  /95 ?% de confiance/, // statistical significance threshold (A/B testing)
  /de 1 % à 2 %/, // arithmetic: doubling the conversion rate doubles revenue
  /95 ?% d'avis positifs/, // supplier selection criterion, not a claim
]

function stripNonStatistical(block: string): string {
  return NON_STATISTICAL.reduce((acc, re) => acc.replace(new RegExp(re, 'g'), ''), block)
}

const BLOG_DIR = path.resolve(__dirname)
const rawFiles = ['articles-part1.ts', 'articles-part2.ts'].map((f) =>
  readFileSync(path.join(BLOG_DIR, f), 'utf8'),
)

describe('blog: statistics need a source', () => {
  it.each(['exemple réel', '4 à 7 %', '4 à 7%', 'Taux de conversion moyen'])(
    'never contains "%s"',
    (needle) => {
      for (const raw of rawFiles) {
        expect(raw.toLowerCase()).not.toContain(needle.toLowerCase())
      }
    },
  )

  it('illustrative blocks say so in visible text', () => {
    for (const a of articles) {
      for (const block of a.content.split(/\n\s*\n/)) {
        if (ILLUSTRATIVE.test(block)) {
          expect(block.replace(/<[^>]+>/g, '')).toMatch(/illustratif/i)
        }
      }
    }
  })

  it.each(articles.map((a) => [a.slug, a] as const))(
    '%s: every percentage has a source nearby',
    (_slug, article) => {
      for (const field of [article.title, article.metaTitle, article.metaDescription, article.excerpt]) {
        expect(field).not.toMatch(PERCENT)
      }
      const blocks = article.content.split(/\n\s*\n/)
      const unsourced = blocks.filter((block, i) => {
        if (!PERCENT.test(stripNonStatistical(block))) return false
        if (ILLUSTRATIVE.test(block)) return false
        if (SOURCE_LINK.test(block)) return false
        const previous = blocks[i - 1] ?? ''
        return !SOURCE_LINK.test(previous)
      })
      expect(unsourced).toEqual([])
    },
  )
})

describe('blog: one mobile share figure everywhere', () => {
  it('uses the sourced 57 % (Worldpay 2025) and no legacy figure', () => {
    const all = rawFiles.join('\n')
    expect(all).not.toMatch(/(?<![\d,])7[03] ?%/)
    expect(all).toContain('57 %')
    expect(all).toContain('worldpay.com')
  })

  it('home feature card uses the same sourced figure', () => {
    const card = readFileSync(
      path.resolve(__dirname, '../../components/marketing/home/DarkFeatureCards.tsx'),
      'utf8',
    )
    const copy = card.split('\n').filter((line) => /^\s*(title|desc):/.test(line)).join('\n')
    expect(copy).not.toMatch(/(?<![\d,])7[03] ?%/)
    expect(card).toContain('57 % des dépenses e-commerce mondiales')
    expect(card).toContain('Worldpay')
  })
})
