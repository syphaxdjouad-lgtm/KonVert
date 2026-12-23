'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CheckCircle, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { translateAuthError } from '@/lib/supabase/auth-errors'
import { MIN_PASSWORD_LENGTH, PASSWORD_TOO_SHORT } from '@/lib/auth/recovery'
import { sendPasswordReset } from '../actions'

const NETWORK_ERROR = 'Connexion impossible. Vérifie ton réseau et réessaie.'
const buttonClass = 'px-4 py-2.5 rounded-xl text-[13px] font-bold inline-flex items-center gap-2 transition-all disabled:opacity-60'
const buttonStyle = { background: 'linear-gradient(135deg, #7c3aed, #5b21b6)', color: '#fff' }

export default function PasswordForm({ email, expired }: { email: string; expired: boolean }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function run(action: () => Promise<string | null>) {
    setPending(true)
    setError(null)
    try {
      const message = await action()
      if (message) setError(message)
      else setDone(true)
    } catch {
      setError(NETWORK_ERROR)
    } finally {
      setPending(false)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < MIN_PASSWORD_LENGTH) { setError(PASSWORD_TOO_SHORT); return }
    if (password !== confirm) { setError('Les deux mots de passe ne correspondent pas.'); return }
    void run(async () => {
      const { error } = await createClient().auth.updateUser({ password })
      return error ? translateAuthError(error).message : null
    })
  }

  const alert = error && (
    <p role="alert" className="text-[13px] font-medium" style={{ color: '#ef4444' }}>{error}</p>
  )

  if (done) {
    return (
      <div role="status" className="space-y-4">
        <p className="flex items-center gap-2 text-[14px] font-semibold" style={{ color: '#16a34a' }}>
          <CheckCircle className="w-4 h-4" />
          {expired ? 'Email envoyé. Vérifie ta boîte mail (et les spams).' : 'Mot de passe modifié. Utilise-le à ta prochaine connexion.'}
        </p>
        {!expired && <Link href="/dashboard" className={buttonClass} style={buttonStyle}>Aller au tableau de bord</Link>}
      </div>
    )
  }

  if (expired) {
    return (
      <div className="space-y-4">
        <p className="text-[14px]" style={{ color: '#0f0f1e' }}>
          Ce lien a expiré, a déjà servi ou a été ouvert dans un autre navigateur. Demande un nouveau lien pour {email}.
        </p>
        {alert}
        <button
          type="button"
          disabled={pending}
          onClick={() => run(async () => {
            const res = await sendPasswordReset()
            return 'error' in res ? res.error ?? NETWORK_ERROR : null
          })}
          className={buttonClass}
          style={buttonStyle}
        >
          {pending && <Loader2 className="w-4 h-4 animate-spin" />}
          Recevoir un nouveau lien
        </button>
      </div>
    )
  }

  const field = (id: string, label: string, value: string, onChange: (v: string) => void) => (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold mb-1.5" style={{ color: '#0f0f1e' }}>{label}</label>
      <input
        id={id}
        type="password"
        autoComplete="new-password"
        required
        value={value}
        onChange={e => { onChange(e.target.value); setError(null) }}
        className="w-full px-4 py-2.5 rounded-xl text-[13px] outline-none transition-all focus:border-[#7c3aed]!"
        style={{ border: '1px solid #E4E2EE', background: '#F5F4FA', color: '#0f0f1e' }}
      />
    </div>
  )

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <p className="text-[13px]" style={{ color: '#6b6b84' }}>
        Compte : {email}. {MIN_PASSWORD_LENGTH} caractères minimum.
      </p>
      {/* Lets password managers attach the new password to the right account. */}
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      {field('new-password', 'Nouveau mot de passe', password, setPassword)}
      {field('confirm-password', 'Confirme le mot de passe', confirm, setConfirm)}
      {alert}
      <button type="submit" disabled={pending} className={buttonClass} style={buttonStyle}>
        {pending && <Loader2 className="w-4 h-4 animate-spin" />}
        {pending ? 'Enregistrement…' : 'Enregistrer le mot de passe'}
      </button>
    </form>
  )
}
