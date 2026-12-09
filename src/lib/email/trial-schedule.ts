// Days of the trial sequence that send an email.
export const TRIAL_DAYS = [1, 3, 7, 10, 12, 13, 14] as const
export type TrialDay = typeof TRIAL_DAYS[number]

/**
 * Email to send today, or null. Only the email of the current day is sent:
 * no catch-up. Otherwise a user whose trial started long ago (or the first
 * run after enabling the cron) received the whole sequence one email per
 * day, including the day-13 offer, out of context.
 * `sent` holds the days already sent; -1 means unsubscribed.
 */
export function pickTrialEmailDay(daysPassed: number, sent: readonly number[]): TrialDay | null {
  if (sent.includes(-1)) return null
  const day = TRIAL_DAYS.find((d) => d === daysPassed)
  return day !== undefined && !sent.includes(day) ? day : null
}
