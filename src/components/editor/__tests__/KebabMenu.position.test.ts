import { describe, it, expect } from 'vitest'
import { computeMenuPosition } from '../KebabMenu'

const vp = { width: 1440, height: 900 }
const menu = { width: 188, height: 120 }

describe('computeMenuPosition', () => {
  it('aligns the menu right edge on the anchor, below it', () => {
    const pos = computeMenuPosition({ top: 72, bottom: 100, left: 300, right: 328 }, vp, menu)
    expect(pos).toEqual({ top: 104, left: 140 })
  })

  it('clamps to the left margin when the anchor is near the left edge', () => {
    const pos = computeMenuPosition({ top: 72, bottom: 100, left: 10, right: 38 }, vp, menu)
    expect(pos.left).toBe(8)
  })

  it('clamps to the right edge of the viewport', () => {
    const pos = computeMenuPosition({ top: 72, bottom: 100, left: 1500, right: 1528 }, vp, menu)
    expect(pos.left + menu.width).toBeLessThanOrEqual(vp.width)
  })

  it('flips above the anchor when there is no room below', () => {
    const pos = computeMenuPosition({ top: 860, bottom: 888, left: 300, right: 328 }, vp, menu)
    expect(pos.top).toBe(860 - 4 - 120)
  })

  it('always stays inside the viewport at 1440 and 1920 px', () => {
    for (const width of [1440, 1920]) {
      const pos = computeMenuPosition(
        { top: 400, bottom: 428, left: 280, right: 308 },
        { width, height: 900 },
        menu,
      )
      expect(pos.left).toBeGreaterThanOrEqual(0)
      expect(pos.left + menu.width).toBeLessThanOrEqual(width)
      expect(pos.top).toBeGreaterThanOrEqual(0)
      expect(pos.top + menu.height).toBeLessThanOrEqual(900)
    }
  })
})
