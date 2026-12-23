// Page where a new password is set, reached from the reset email.
export const PASSWORD_PATH = '/dashboard/settings/password'

// Return address of the auth emails. The link carries a code that only
// /auth/callback exchanges for a session, before going on to `next`.
export function authCallbackUrl(origin: string, next: string): string {
  return `${origin}/auth/callback?${new URLSearchParams({ next }).toString()}`
}

// Aligné sur la règle Supabase Auth du projet et le message weak_password
// de auth-errors.ts (8 caractères). À changer ensemble si la règle évolue.
export const MIN_PASSWORD_LENGTH = 8
export const PASSWORD_TOO_SHORT = `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`
