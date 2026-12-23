// A free preview expires this many days after its creation.
export const PREVIEW_TTL_DAYS = 7

// Days of the sequence that send an email (day 0 leaves right after the
// generation). The last one ("deleted in 24 hours") goes out the day before
// the expiry: at day 7 the preview is already gone.
export const PREVIEW_DAYS = [1, 3, 5, 6] as const
export type PreviewDay = typeof PREVIEW_DAYS[number]
const LAST_DAY = 6

/** Email to send today, or null. `sent` holds the days already sent; -1 means unsubscribed. */
export function pickPreviewEmailDay(daysPassed: number, sent: readonly number[]): PreviewDay | null {
  if (sent.includes(-1)) return null
  if (daysPassed >= LAST_DAY) return sent.includes(LAST_DAY) ? null : LAST_DAY
  return PREVIEW_DAYS.find(d => d <= daysPassed && !sent.includes(d)) ?? null
}
