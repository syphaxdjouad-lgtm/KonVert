import { describe, it, expect } from 'vitest'
import { reusablePublishedId } from '../publish-target'

describe('reusablePublishedId', () => {
  it('reuses the id when the page was published to the same store', () => {
    expect(reusablePublishedId({ store_id: 's1', published_id: 42 }, 's1')).toBe(42)
  })

  it('ignores the id when the page was published to another store', () => {
    expect(reusablePublishedId({ store_id: 's1', published_id: 42 }, 's2')).toBeNull()
  })

  it('ignores the id when the publishing store is unknown (legacy rows)', () => {
    expect(reusablePublishedId({ store_id: null, published_id: 42 }, 's1')).toBeNull()
  })

  it('returns null when the page was never published', () => {
    expect(reusablePublishedId({ store_id: 's1', published_id: null }, 's1')).toBeNull()
  })
})
