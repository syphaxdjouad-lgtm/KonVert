import { z } from 'zod'
import { generatedPageSchema } from '@/lib/pages/persist-generated'
import { STYLE_IDS } from '@/lib/styles'

// Everything the caller sends is checked before a credit is taken and before
// the AI is paid for: past that point, a failure is ours and the credit goes
// back. Unknown keys are kept, null means absent (as the wizard sends it).

const text = z.string().max(100_000).nullish()
const name = z.string().max(200).nullish()
const amount = z.union([z.string().max(200), z.number()]).nullish()
const images = z.array(z.string().max(4096)).max(200).nullish()

const productSchema = z.looseObject({
  title: text,
  description: text,
  product_name: text,
  headline: text,
  subtitle: text,
  images,
  price: amount,
  original_price: amount,
  currency: name,
  currency_uncertain: z.boolean().nullish(),
  variants: z.array(z.looseObject({ name: text, values: z.array(z.string()).nullish() })).max(500).nullish(),
  rating: z.number().nullish(),
  reviews_count: z.number().nullish(),
  source_url: z.string().max(4096).nullish(),
  social_links: z.array(z.string()).max(200).nullish(),
  partial: z.boolean().nullish(),
  scrape_warning: text,
})

export const generateInputSchema = z.looseObject({
  engine: name,
  styleId: z.string().refine((id) => (STYLE_IDS as readonly string[]).includes(id)).nullish(),
  url: z.string().max(4096).nullish(),
  product: productSchema.nullish(),
  images,
  language: name,
  tone: name,
  brand: name,
  page: generatedPageSchema.optional(),
}).superRefine(({ engine, styleId, page }, ctx) => {
  // Each engine only renders its own styles: a mismatch would fail, or store
  // the page under a style it does not have, after the AI has been paid for.
  if (!page) return
  const isV3 = (STYLE_IDS as readonly string[]).includes(page.style)
  if (isV3 !== (engine === 'v3') || (isV3 && styleId && styleId !== page.style)) {
    ctx.addIssue({ code: 'custom', path: ['page'], message: 'style does not match engine' })
  }
})
