// Formatting used by the server-rendered "Mes pages" list. Server (Vercel,
// UTC, en-US default locale) and browser (Europe/Paris, fr) must produce the
// exact same text, otherwise React throws hydration error #418. So: explicit
// time zone for dates, and a hand-rolled thousands separator instead of
// Number#toLocaleString() which depends on the runtime's default locale.

const PARIS_DATE = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

/** "2026-12-05T23:30:00Z" → "06/12/2026" (date in Paris, whatever the runtime TZ). */
export function formatPageDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return PARIS_DATE.format(date)
}

/** 1234567 → "1 234 567" (narrow no-break space, as fr-FR does). */
export function formatCount(n: number): string {
  const safe = Number.isFinite(n) ? Math.trunc(n) : 0
  const sign = safe < 0 ? '-' : ''
  return sign + String(Math.abs(safe)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}
