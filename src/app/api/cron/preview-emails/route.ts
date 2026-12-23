import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import * as Sentry from '@sentry/nextjs'
import { sendEmail } from '@/lib/email'
import {
  emailPreviewDay1,
  emailPreviewDay3,
  emailPreviewDay5,
  emailPreviewDay7,
} from '@/lib/email/preview-templates'
import { safeCompare } from '@/lib/security/safe-compare'
import { pickPreviewEmailDay, type PreviewDay } from '@/lib/email/preview-schedule'
import { eachRow } from '@/lib/cron/each-row'

// Vercel Pro = 60s. Sans maxDuration explicite, la fonction peut être coupée
// à 10s (Hobby) en cas de downgrade plan, ce qui interromprait silencieusement
// le batch d'envois et marquerait les emails comme "sent" sans qu'ils partent.
export const maxDuration = 60
export const runtime = 'nodejs'


function getEmailForDay(
  day: PreviewDay,
  name: string,
  previewUrl: string,
  productTitle: string,
  email: string
) {
  switch (day) {
    case 1: return emailPreviewDay1(name, previewUrl, productTitle, email)
    case 3: return emailPreviewDay3(name, previewUrl, productTitle, email)
    case 5: return emailPreviewDay5(name, previewUrl, email)
    case 6: return emailPreviewDay7(name, previewUrl, productTitle, email)
  }
}

const DAY_MS = 24 * 60 * 60 * 1000

type PreviewRow = {
  id: string
  email: string | null
  name: string | null
  product_title: string
  emails_sent: number[] | null
  created_at: string | null
}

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

  const now = new Date()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://konvertpilot.com'
  let sent = 0
  let errors = 0
  let skipped = 0

  // Previews actives non converties, assez anciennes pour un premier email.
  const fetchPage = (afterId: string | null, limit: number) => {
    let query = supabaseAdmin
      .from('public_previews')
      .select('id, email, name, product_title, emails_sent, created_at, expires_at, converted')
      .eq('converted', false)
      .gt('expires_at', now.toISOString())
      .lte('created_at', new Date(now.getTime() - DAY_MS).toISOString())
    if (afterId) query = query.gt('id', afterId)
    return query.order('id').limit(limit).returns<PreviewRow[]>()
  }

  const handle = async (preview: PreviewRow) => {
    if (!preview.email || !preview.created_at) { skipped++; return }

    const createdAt = new Date(preview.created_at)
    const daysPassed = Math.floor((now.getTime() - createdAt.getTime()) / DAY_MS)
    const emailsSent: number[] = preview.emails_sent ?? []

    // Sentinel -1 : utilisateur désinscrit via /unsubscribe → on n'envoie plus rien.
    const dayToSend = pickPreviewEmailDay(daysPassed, emailsSent)
    if (dayToSend === null) { skipped++; return }

    try {
      const name = preview.name || preview.email.split('@')[0]
      const previewUrl = `${appUrl}/preview/${preview.id}`
      const { subject, html } = getEmailForDay(dayToSend, name, previewUrl, preview.product_title, preview.email)

      // Marquer AVANT d'envoyer pour éviter les doublons
      const { error: updateErr } = await supabaseAdmin
        .from('public_previews')
        .update({ emails_sent: [...emailsSent, dayToSend] })
        .eq('id', preview.id)

      if (updateErr) throw updateErr

      await sendEmail({
        to: preview.email,
        subject,
        html,
        from: 'KONVERT <contact@konvertpilot.com>',
      })

      sent++
    } catch (err) {
      console.error(`[cron/preview-emails] Erreur preview ${preview.id}:`, err)
      Sentry.captureException(err, {
        tags: { cron: 'preview-emails', phase: 'send' },
        extra: { preview_id: preview.id, day: dayToSend },
      })
      errors++
    }
  }

  let checked = 0
  try {
    const run = await eachRow(fetchPage, handle)
    checked = run.checked
    if (!run.complete) {
      Sentry.captureMessage('[cron/preview-emails] temps écoulé avant la fin de la liste', { level: 'error', extra: { sent, checked } })
    }
  } catch (error) {
    console.error('[cron/preview-emails] Supabase error:', error)
    Sentry.captureException(error, { tags: { cron: 'preview-emails', phase: 'fetch' } })
    return NextResponse.json({ error: 'Erreur Supabase' }, { status: 500 })
  }

  // Alerte Sentry au-delà de 5% d'erreurs sur le batch — voir trial-emails.
  if (errors > 0 && errors / Math.max(1, checked) > 0.05) {
    Sentry.captureMessage('[cron/preview-emails] taux d\'erreur élevé', {
      level: 'error',
      extra: { sent, errors, skipped, checked },
    })
  }

  return NextResponse.json({
    sent,
    errors,
    skipped,
    checked,
  })
}
