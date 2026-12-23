import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

/** 403 response unless the account has the Agency plan, null when it does. */
export async function requireAgencyPlan(supabase: SupabaseClient, userId: string): Promise<NextResponse | null> {
  const { data: profile } = await supabase
    .from('users')
    .select('plan')
    .eq('id', userId)
    .single()

  if (profile?.plan === 'agency') return null
  return NextResponse.json(
    { error: 'Le mode Agence est réservé au plan Agency — upgrade requis' },
    { status: 403 }
  )
}
