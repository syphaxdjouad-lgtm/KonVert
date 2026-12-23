/** @vitest-environment happy-dom */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const m = vi.hoisted(() => ({ updateUser: vi.fn(), sendPasswordReset: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { updateUser: m.updateUser } }) }))
vi.mock('../actions', () => ({ sendPasswordReset: m.sendPasswordReset }))

import PasswordForm from './PasswordForm'

beforeEach(() => {
  m.updateUser.mockReset().mockResolvedValue({ error: null })
  m.sendPasswordReset.mockReset().mockResolvedValue({ success: true })
})
afterEach(cleanup)

function submit(password: string, confirm = password) {
  fireEvent.change(screen.getByLabelText('Nouveau mot de passe'), { target: { value: password } })
  fireEvent.change(screen.getByLabelText('Confirme le mot de passe'), { target: { value: confirm } })
  fireEvent.click(screen.getByRole('button', { name: /Enregistrer/ }))
}

describe('PasswordForm', () => {
  it('saves the new password and confirms it', async () => {
    render(<PasswordForm email="lea@example.com" expired={false} />)
    submit('un-bon-secret')
    await screen.findByText(/Mot de passe modifié/)
    expect(m.updateUser).toHaveBeenCalledWith({ password: 'un-bon-secret' })
  })

  it.each([
    ['court', 'court', /au moins 8 caractères/],
    ['un-bon-secret', 'autre-secret', /ne correspondent pas/],
  ])('refuses %s / %s without calling Supabase', async (a, b, message) => {
    render(<PasswordForm email="lea@example.com" expired={false} />)
    submit(a, b)
    expect((await screen.findByRole('alert')).textContent).toMatch(message)
    expect(m.updateUser).not.toHaveBeenCalled()
  })

  it.each([
    ['same_password', /différent de l'ancien/],
    ['session_not_found', /session a expiré/],
    ['weak_password', /trop faible/],
  ])('explains the error %s in French', async (code, message) => {
    m.updateUser.mockResolvedValue({ error: { code, message: 'english text' } })
    render(<PasswordForm email="lea@example.com" expired={false} />)
    submit('un-bon-secret')
    expect((await screen.findByRole('alert')).textContent).toMatch(message)
  })

  it('network failure: shows an error and the button works again', async () => {
    m.updateUser.mockRejectedValue(new Error('network'))
    render(<PasswordForm email="lea@example.com" expired={false} />)
    submit('un-bon-secret')
    await screen.findByRole('alert')
    expect((screen.getByRole('button', { name: /Enregistrer/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('disables the button while saving', async () => {
    m.updateUser.mockReturnValue(new Promise(() => {}))
    render(<PasswordForm email="lea@example.com" expired={false} />)
    submit('un-bon-secret')
    await waitFor(() => expect((screen.getByRole('button', { name: /Enregistrement/ }) as HTMLButtonElement).disabled).toBe(true))
  })

  it('expired link: no form, offers a new link', async () => {
    render(<PasswordForm email="lea@example.com" expired />)
    expect(screen.queryByLabelText('Nouveau mot de passe')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /nouveau lien/ }))
    await screen.findByText(/Email envoyé/)
    expect(m.sendPasswordReset).toHaveBeenCalledTimes(1)
  })
})
