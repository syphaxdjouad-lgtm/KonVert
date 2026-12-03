import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { supabaseAdmin } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Preview',
  robots: { index: false, follow: false },
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PreviewLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()

  // Unknown id → real 404. On a DB error we fall through and let the client
  // page show its own error state rather than claim the preview is gone.
  // Expired previews stay on the page, which explains the expiry.
  let missing = false
  try {
    const { data, error } = await supabaseAdmin
      .from('public_previews')
      .select('id')
      .eq('id', id)
      .maybeSingle()
    missing = !error && !data
  } catch (err) {
    console.error('[preview/layout]', err)
  }
  if (missing) notFound()

  return children
}
