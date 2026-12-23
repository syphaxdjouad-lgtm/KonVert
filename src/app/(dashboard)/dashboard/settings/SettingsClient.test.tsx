/** @vitest-environment happy-dom */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const m = vi.hoisted(() => ({ deleteAccount: vi.fn(), push: vi.fn() }))
vi.mock('./actions', () => ({ deleteAccount: m.deleteAccount, sendPasswordReset: vi.fn(), updateProfileName: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push }) }))

import SettingsClient from './SettingsClient'

afterEach(() => { cleanup(); vi.clearAllMocks() })

function confirmDeletion() {
  render(<SettingsClient initialName="Léa" email="a@b.co" showDeleteOnly />)
  fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }))
  fireEvent.change(screen.getByPlaceholderText('SUPPRIMER'), { target: { value: 'SUPPRIMER' } })
  fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }))
}

describe('SettingsClient — account deletion', () => {
  it('shows why the deletion failed and stays on the page', async () => {
    m.deleteAccount.mockResolvedValue({ error: 'Ton abonnement n\'a pas pu être résilié.' })
    confirmDeletion()
    expect((await screen.findByRole('alert')).textContent).toMatch(/pas pu être résilié/)
    expect(m.push).not.toHaveBeenCalled()
  })

  it('shows an error when the request is interrupted', async () => {
    m.deleteAccount.mockRejectedValue(new Error('network'))
    confirmDeletion()
    expect((await screen.findByRole('alert')).textContent).toMatch(/interrompue/)
  })

  it('leaves the dashboard on success', async () => {
    m.deleteAccount.mockResolvedValue({ success: true })
    confirmDeletion()
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/'))
  })
})
