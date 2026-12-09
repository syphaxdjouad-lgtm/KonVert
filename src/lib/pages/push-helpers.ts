// Shared bits of the /api/*/push routes.

/** Parsed `{ store_id, page_id }` body, or null when the body is not a JSON object. */
export async function readPushBody(
  req: Request,
): Promise<{ store_id?: unknown; page_id?: unknown } | null> {
  const raw: unknown = await req.json().catch(() => null)
  return raw && typeof raw === 'object' ? (raw as { store_id?: unknown; page_id?: unknown }) : null
}

// Shown when the store accepted the page but saving it in our database
// failed. The page is live: answering an error would make the user retry
// and create a duplicate on the store.
export const PUSH_SAVE_WARNING =
  'Page publiée sur la boutique, mais son suivi n\'a pas pu être enregistré. Ne la republie pas : contacte le support si elle n\'apparaît pas comme publiée.'

export async function reportPushSaveError(route: string, message: string, pageId: string): Promise<void> {
  console.error(`[${route}] pages update failed:`, message)
  // Monitoring is best-effort: it must never turn a published page into an error.
  try {
    const Sentry = await import('@sentry/nextjs').catch(() => null)
    Sentry?.captureMessage?.('Push: page update failed after publish', {
      level: 'error',
      tags: { route },
      extra: { pageId, message },
    })
  } catch { /* ignore */ }
}
