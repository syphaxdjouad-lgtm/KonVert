import { NextRequest, NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { safeCompare } from '@/lib/security/safe-compare'

export const runtime = 'nodejs'
export const maxDuration = 60

// Rétention : une preview gratuite expirée depuis plus de 30 jours est
// supprimée (email, prénom, contenu généré). Les lignes portant la sentinelle
// de désabonnement (-1 dans emails_sent) sont conservées : elles servent de
// liste d'opposition pour ne pas relancer la séquence email.
const PURGE_AFTER_DAYS = 30

function isAuthorized(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) return false
  const header = req.headers.get('authorization') ?? ''
  return safeCompare(header, `Bearer ${cronSecret}`)
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  }

  const cutoff = new Date(Date.now() - PURGE_AFTER_DAYS * 24 * 60 * 60 * 1000).toISOString()

  const { count, error } = await supabaseAdmin
    .from('public_previews')
    .delete({ count: 'exact' })
    .lt('expires_at', cutoff)
    .not('emails_sent', 'cs', '{-1}')

  if (error) {
    console.error('[cron/purge-previews]', error.message)
    Sentry.captureException(new Error(`purge-previews: ${error.message}`))
    return NextResponse.json({ error: 'Purge échouée' }, { status: 500 })
  }

  return NextResponse.json({ deleted: count ?? 0, cutoff })
}
