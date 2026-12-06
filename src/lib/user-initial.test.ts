import { describe, expect, it } from 'vitest'
import { getUserInitial } from './user-initial'

describe('getUserInitial', () => {
  it('prend la première lettre du nom du profil en majuscule', () => {
    expect(getUserInitial('yayajsmb007', 'autre@example.com')).toBe('Y')
  })

  it("ignore les espaces en tête du nom", () => {
    expect(getUserInitial('  marie', 'x@example.com')).toBe('M')
  })

  it("retombe sur l'email si le nom est vide ou absent", () => {
    expect(getUserInitial('', 'zoe@example.com')).toBe('Z')
    expect(getUserInitial('   ', 'zoe@example.com')).toBe('Z')
    expect(getUserInitial(null, 'zoe@example.com')).toBe('Z')
    expect(getUserInitial(undefined, 'zoe@example.com')).toBe('Z')
  })

  it('gère les lettres accentuées', () => {
    expect(getUserInitial('élodie', null)).toBe('É')
  })

  it('ne coupe pas un caractère hors BMP', () => {
    expect(getUserInitial('𝒜lice', null)).toBe('𝒜')
  })

  it("renvoie '?' sans nom ni email", () => {
    expect(getUserInitial(null, null)).toBe('?')
  })
})
