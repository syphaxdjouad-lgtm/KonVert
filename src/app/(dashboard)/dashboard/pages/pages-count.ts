// Header counter of the "Mes pages" list. It counts pages in the list, not
// the monthly quota (that one lives on the overview, from PLAN_LIMITS), so it
// must never read like "used / limit".
export function formatPagesCount(shown: number, total: number): string {
  const plural = (n: number) => (n > 1 ? 's' : '')
  if (shown === total) return `${total} page${plural(total)}`
  return `${shown} page${plural(shown)} affichée${plural(shown)} sur ${total}`
}
