import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { rateLimitAsync } from '@/lib/security/ratelimit'
import { uploadProductImage } from '@/lib/storage/images'

export const maxDuration = 30

// POST /api/upload-image — multipart/form-data { file: File }
// Distinct from /api/upload (pages-images bucket / builder).
// This endpoint targets konvert-product-images for V3 product dashboard uploads.
// Returns { url: string, path: string }.
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
  }

  // Rate limit: 20 uploads/min per account (not per IP) — same budget as /api/upload.
  const rl = await rateLimitAsync(`upload-image:${user.id}`, 20, 60_000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Trop d'uploads, réessaie dans une minute." },
      {
        status: 429,
        headers: { 'Retry-After': String(Math.max(1, Math.ceil(rl.retryAfterMs / 1000))) },
      },
    )
  }

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: 'Body invalide (multipart attendu)' }, { status: 400 })
  }

  const file = formData.get('file')
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: 'Champ "file" manquant' }, { status: 400 })
  }

  try {
    const result = await uploadProductImage(file, user.id)
    return NextResponse.json(result)
  } catch (e) {
    // Only fixed messages go back to the client; details stay in server logs.
    const message = e instanceof Error ? e.message : ''
    if (message.startsWith('File too large')) {
      return NextResponse.json({ error: 'Fichier trop volumineux (10 Mo max)' }, { status: 400 })
    }
    if (message.startsWith('Unsupported type')) {
      return NextResponse.json({ error: 'Format non supporté (JPG, PNG, WEBP, GIF, AVIF)' }, { status: 400 })
    }
    console.error('[/api/upload-image]', e)
    return NextResponse.json({ error: 'Upload impossible' }, { status: 500 })
  }
}
