const PAGE_SIZE = 500
// The email crons have 60 s (maxDuration): stop early enough to finish the
// current send and report.
const TIME_BUDGET_MS = 50_000

type Page<T> = { data: T[] | null; error: { message: string } | null }

/**
 * Runs `handle` on every row, page by page. `fetchPage` must order by id and
 * return the rows after `afterId`. `complete` is false when time ran out.
 */
export async function eachRow<T extends { id: string }>(
  fetchPage: (afterId: string | null, limit: number) => PromiseLike<Page<T>>,
  handle: (row: T) => Promise<void>,
): Promise<{ checked: number; complete: boolean }> {
  const deadline = Date.now() + TIME_BUDGET_MS
  let checked = 0
  let afterId: string | null = null
  for (;;) {
    const { data, error }: Page<T> = await fetchPage(afterId, PAGE_SIZE)
    if (error) throw error
    const rows = data ?? []
    for (const row of rows) {
      if (Date.now() >= deadline) return { checked, complete: false }
      await handle(row)
      checked++
    }
    if (rows.length < PAGE_SIZE) return { checked, complete: true }
    afterId = rows[rows.length - 1]!.id
  }
}
