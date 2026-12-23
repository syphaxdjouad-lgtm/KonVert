import { describe, it, expect } from 'vitest'
import { PREVIEW_TTL_DAYS, pickPreviewEmailDay } from './preview-schedule'

describe('pickPreviewEmailDay', () => {
  it('a daily run sends the whole sequence before the preview expires', () => {
    const sent: number[] = []
    for (let day = 0; day < PREVIEW_TTL_DAYS; day++) {
      const pick = pickPreviewEmailDay(day, sent)
      if (pick !== null) sent.push(pick)
    }
    expect(sent).toEqual([1, 3, 5, 6])
  })

  it('on the last day the final email goes first, even after missed ones', () => {
    expect(pickPreviewEmailDay(6, [1])).toBe(6)
    expect(pickPreviewEmailDay(6, [1, 3, 5, 6])).toBeNull()
  })

  it('sends nothing to unsubscribed people', () => {
    expect(pickPreviewEmailDay(6, [-1])).toBeNull()
  })
})
