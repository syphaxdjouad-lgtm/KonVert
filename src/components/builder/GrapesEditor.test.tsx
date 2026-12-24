// @vitest-environment jsdom
// Le moteur GrapesJS est simulé : on teste ce que l'écran lui branche.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import GrapesEditor from './GrapesEditor'

const h = vi.hoisted(() => ({ on: {} as Record<string, (arg: unknown) => void> }))
vi.mock('grapesjs/dist/css/grapes.min.css', () => ({}))
vi.mock('@/components/dashboard/Leadmeter', () => ({ default: () => null }))
vi.mock('grapesjs', () => ({
  default: {
    init: () => ({
      on: (name: string, fn: (arg: unknown) => void) => { h.on[name] = fn },
      destroy: () => {}, getHtml: () => '', getCss: () => '', DeviceManager: { select: () => {} },
    }),
  },
}))
afterEach(() => { cleanup(); h.on = {} })

describe('écrire dans un bouton de la page', () => {
  async function frame(html: string) {
    render(<GrapesEditor html="<p></p>" onSave={() => {}} />)
    await waitFor(() => expect(h.on['canvas:frame:load']).toBeTruthy())
    const doc = document.implementation.createHTMLDocument()
    doc.body.innerHTML = html
    const execCommand = vi.fn()
    Object.assign(doc, { execCommand })
    h.on['canvas:frame:load']!({ window: { document: doc } })
    const press = (key: string, init = {}) => doc.body.firstElementChild!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
    return { press, execCommand }
  }

  it('la barre d’espace écrit une espace au lieu de cliquer', async () => {
    const { press, execCommand } = await frame('<button contenteditable="true">Je</button>')
    expect(press(' ')).toBe(false) // le clic du navigateur est annulé
    expect(execCommand.mock.calls).toEqual([['insertText', false, ' ']])
  })

  it.each([
    ['bouton non édité', '<button>Je</button>', ' ', {}],
    ['autre touche', '<button contenteditable="true">Je</button>', 'a', {}],
    ['raccourci', '<button contenteditable="true">Je</button>', ' ', { ctrlKey: true }],
    ['paragraphe', '<p contenteditable="true">Je</p>', ' ', {}],
  ])('%s : rien ne change', async (_, html, key, init) => {
    const { press, execCommand } = await frame(html)
    expect(press(key, init)).toBe(true)
    expect(execCommand).not.toHaveBeenCalled()
  })
})

// Les positions réelles se mesurent dans un navigateur ; ici, ce qui les permet.
describe('barre d’outils sur téléphone', () => {
  it('les écrans se réduisent à leur icône, en gardant leur nom ; rien ne se coupe en deux lignes', () => {
    render(<GrapesEditor html="<p></p>" onSave={() => {}} />)
    for (const name of ['desktop', 'tablet', 'mobile']) {
      const button = screen.getByRole('button', { name })
      expect(button.querySelector('.hidden')?.className).toContain('sm:inline')
      expect(button.getAttribute('aria-pressed')).toBe(String(name === 'desktop'))
    }
    expect(screen.getByRole('button', { name: 'Export HTML' }).className).toContain('whitespace-nowrap')
    expect(screen.getByRole('button', { name: 'Sauvegarder' }).className).toContain('whitespace-nowrap')
  })
})
