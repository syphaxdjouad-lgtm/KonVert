import { describe, it, expect } from 'vitest'
import { translateAuthError } from './auth-errors'

describe('translateAuthError', () => {
  it('email non confirmé (code ou message)', () => {
    expect(translateAuthError({ code: 'email_not_confirmed', message: 'Email not confirmed' }).kind).toBe('unconfirmed')
    expect(translateAuthError({ message: 'Email not confirmed' }).message).toMatch(/pas encore confirmé/)
  })
  it('identifiants invalides', () => {
    expect(translateAuthError({ message: 'Invalid login credentials' }).message).toBe('Email ou mot de passe incorrect.')
  })
  it('trop de tentatives', () => {
    expect(translateAuthError({ status: 429, message: 'Request rate limit reached' }).kind).toBe('rate_limited')
    expect(translateAuthError({ code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' }).kind).toBe('rate_limited')
    expect(translateAuthError({ message: 'For security purposes, you can only request this after 42 seconds.' }).kind).toBe('rate_limited')
  })
  it('jamais de message anglais brut', () => {
    const r = translateAuthError({ message: 'Some new English error' })
    expect(r.kind).toBe('other')
    expect(r.message).not.toMatch(/error/i)
  })
})
