// Destination chosen at signup (plan, interval, coupon), kept in the browser
// until the email is confirmed: a confirmation sent again from the login page
// leads to the same place. Tied to the email, for shared browsers. The value
// is validated by /auth/callback like any other `next`.
const KEY = 'konvert_pending_next'

const normalize = (email: string) => email.trim().toLowerCase()

export function rememberPendingNext(email: string, next: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ email: normalize(email), next }))
  } catch { /* storage unavailable: default destination */ }
}

export function readPendingNext(email: string): string {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { email?: unknown; next?: unknown } | null
    if (saved?.email === normalize(email) && typeof saved.next === 'string') return saved.next
  } catch { /* unreadable: default destination */ }
  return '/dashboard'
}
