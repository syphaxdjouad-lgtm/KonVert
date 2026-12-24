// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BuyButtonPicker } from '../BuyButtonPicker'

afterEach(cleanup)

const HTML = '<style>.off{display:none}</style><button>Lampe</button><button class="off">Commander</button>'
const setup = (html = HTML, busy = false) => {
  const onConfirm = vi.fn()
  render(<BuyButtonPicker html={html} page={{}} choice={{}} onConfirm={onConfirm} busy={busy} />)
  return { onConfirm, submit: screen.getByRole<HTMLButtonElement>('button', { name: 'Valider ces boutons' }) }
}

describe('« Valider » grisé dit pourquoi', () => {
  it('seul un bouton non affiché est coché', () => {
    const { onConfirm, submit } = setup()
    expect(submit.disabled).toBe(true)
    const why = screen.getByText(/n’est pas affiché sur la page.*Coche aussi un bouton affiché/)
    expect(submit.getAttribute('aria-describedby')).toBe(why.id)
    fireEvent.click(screen.getByLabelText('Lampe'))
    expect(submit.disabled).toBe(false)
    expect(screen.queryByText(/n’est pas affiché sur la page/)).toBeNull()
    fireEvent.click(submit)
    expect(onConfirm).toHaveBeenCalledWith({ lampe: true, commander: true })
  })

  it('rien n’est coché', () => {
    const { submit } = setup('<button>Lampe</button>')
    expect(submit.disabled).toBe(true)
    expect(screen.getByText('Coche au moins un bouton pour valider.')).toBeTruthy()
  })

  it('aucun bouton de la page n’est affiché : l’issue est donnée', () => {
    setup('<style>.off{display:none}</style><button class="off">Commander</button>')
    expect(screen.getByText(/Aucun bouton de cette page n’est affiché.*Génère/)).toBeTruthy()
  })

  it('enregistrement en cours : aucune explication à tort', () => {
    setup('<button>Commander</button>', true)
    expect(screen.queryByText(/Coche au moins/)).toBeNull()
  })
})
