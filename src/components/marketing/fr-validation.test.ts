import { describe, expect, it } from 'vitest'
import { frenchValidationMessage, frValidation } from './fr-validation'

const ok = { valueMissing: false, typeMismatch: false, tooShort: false, patternMismatch: false }

describe('frenchValidationMessage', () => {
  it('covers the common native errors in French', () => {
    expect(frenchValidationMessage({ type: 'text', validity: { ...ok, valueMissing: true } }))
      .toBe('Ce champ est obligatoire.')
    expect(frenchValidationMessage({ type: 'email', validity: { ...ok, typeMismatch: true } }))
      .toMatch(/adresse email valide/)
    expect(frenchValidationMessage({ type: 'url', validity: { ...ok, typeMismatch: true } }))
      .toMatch(/adresse web valide/)
    expect(frenchValidationMessage({ type: 'password', minLength: 8, validity: { ...ok, tooShort: true } }))
      .toBe('Saisis au moins 8 caractères.')
  })

  it('returns an empty message for a valid field', () => {
    expect(frenchValidationMessage({ type: 'text', validity: ok })).toBe('')
  })

  it('sets then clears the custom message', () => {
    let message = 'unset'
    const field = {
      type: 'text',
      validity: { ...ok, valueMissing: true },
      setCustomValidity: (m: string) => { message = m },
    }
    frValidation.onInvalid({ currentTarget: field })
    expect(message).toBe('Ce champ est obligatoire.')
    frValidation.onInput({ currentTarget: field })
    expect(message).toBe('')
  })
})
