import { describe, it, expect } from 'vitest'
import { pickTrialEmailDay } from './trial-schedule'

describe('pickTrialEmailDay', () => {
  it('sends the email of the current day', () => {
    expect(pickTrialEmailDay(1, [])).toBe(1)
    expect(pickTrialEmailDay(13, [1, 3, 7, 10, 12])).toBe(13)
  })

  it('does not catch up on missed emails for a user whose trial started long ago', () => {
    expect(pickTrialEmailDay(200, [])).toBeNull()
    expect(pickTrialEmailDay(20, [1])).toBeNull()
  })

  it('never sends the day-13 offer on another day', () => {
    for (let d = 0; d < 60; d++) {
      if (d !== 13) expect(pickTrialEmailDay(d, [])).not.toBe(13)
    }
  })

  it('sends nothing on days without an email, or twice the same day', () => {
    expect(pickTrialEmailDay(2, [])).toBeNull()
    expect(pickTrialEmailDay(3, [3])).toBeNull()
  })

  it('sends nothing to unsubscribed users', () => {
    expect(pickTrialEmailDay(3, [-1])).toBeNull()
  })
})
