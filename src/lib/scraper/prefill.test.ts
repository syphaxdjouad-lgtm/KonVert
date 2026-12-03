import { describe, it, expect } from 'vitest'
import { manualPrefillFromScrape } from './prefill'

describe('manualPrefillFromScrape', () => {
  it('cas prod 04/12 : ne préremplit pas le widget AliExpress', () => {
    const out = manualPrefillFromScrape({
      title: '',
      description: "- [I&#39;m shopping for...](https://www.aliexpress.us/item/1005009682170066.html#search-key)",
    })
    expect(out).toEqual({ product_name: '', subtitle: '', price: '' })
  })

  it('décode les entités pour le champ de saisie', () => {
    const out = manualPrefillFromScrape({ title: 'Men&#39;s Watch', description: 'Bracelet cuir &amp; acier', price: '19.99' })
    expect(out).toEqual({ product_name: "Men's Watch", subtitle: 'Bracelet cuir & acier', price: '19.99' })
  })

  it('tronque la description à 200 caractères', () => {
    expect(manualPrefillFromScrape({ description: 'a'.repeat(300) }).subtitle).toHaveLength(200)
  })
})
