// Traduction FR des erreurs Supabase Auth affichées à l'utilisateur.
// Le code (`error.code`, supabase-js ≥ 2.43) prime ; le message anglais sert
// de repli. Jamais de message anglais brut à l'écran.

export type AuthErrorKind = 'unconfirmed' | 'invalid_credentials' | 'rate_limited' | 'already_registered' | 'weak_password' | 'invalid_email' | 'other'

export type AuthErrorLike = { message?: string; code?: string; status?: number } | null | undefined

const MESSAGES: Record<AuthErrorKind, string> = {
  unconfirmed: 'Ton email n\'est pas encore confirmé. Clique sur le lien reçu par email, ou renvoie-le ci-dessous.',
  invalid_credentials: 'Email ou mot de passe incorrect.',
  rate_limited: 'Trop de tentatives. Patiente quelques minutes avant de réessayer.',
  already_registered: 'Un compte existe déjà avec cet email. Connecte-toi ou réinitialise ton mot de passe.',
  weak_password: 'Mot de passe trop faible. Utilise au moins 8 caractères.',
  invalid_email: 'Adresse email invalide.',
  other: 'Une erreur est survenue. Réessaie dans un instant.',
}

export function classifyAuthError(error: AuthErrorLike): AuthErrorKind {
  const code = error?.code ?? ''
  const msg = (error?.message ?? '').toLowerCase()
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) return 'unconfirmed'
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) return 'invalid_credentials'
  if (error?.status === 429 || code.startsWith('over_') || msg.includes('rate limit') || msg.includes('for security purposes') || msg.includes('too many')) return 'rate_limited'
  if (code === 'user_already_exists' || code === 'email_exists' || msg.includes('already registered')) return 'already_registered'
  if (code === 'weak_password' || msg.includes('password should')) return 'weak_password'
  if (code === 'email_address_invalid' || msg.includes('invalid format') || (msg.includes('email address') && msg.includes('invalid'))) return 'invalid_email'
  return 'other'
}

export function translateAuthError(error: AuthErrorLike): { kind: AuthErrorKind; message: string } {
  const kind = classifyAuthError(error)
  return { kind, message: MESSAGES[kind] }
}
