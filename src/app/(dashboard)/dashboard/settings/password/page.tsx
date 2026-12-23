import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft, Shield } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { loginRedirectPath } from '@/lib/security/safe-next-path'
import { PASSWORD_PATH } from '@/lib/auth/recovery'
import PasswordForm from './PasswordForm'

export const metadata: Metadata = { title: 'Nouveau mot de passe' }

export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(loginRedirectPath(PASSWORD_PATH))

  return (
    <div className="p-8" style={{ maxWidth: '720px', margin: '0 auto' }}>
      <Link href="/dashboard/settings" className="inline-flex items-center gap-1.5 text-[13px] font-semibold mb-4" style={{ color: '#6b6b84' }}>
        <ArrowLeft className="w-3.5 h-3.5" /> Paramètres
      </Link>
      <h1 className="text-3xl font-black mb-8" style={{ color: '#0f0f1e', letterSpacing: '-0.02em' }}>
        Nouveau mot de passe
      </h1>

      <section className="rounded-2xl p-6" style={{ background: '#fff', border: '1px solid #E4E2EE' }}>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: '#f3f0ff' }}>
            <Shield className="w-4 h-4" style={{ color: '#7c3aed' }} />
          </div>
          <h2 className="text-[15px] font-black" style={{ color: '#0f0f1e' }}>Sécurité</h2>
        </div>
        <PasswordForm email={user.email ?? ''} expired={error === 'expired'} />
      </section>
    </div>
  )
}
