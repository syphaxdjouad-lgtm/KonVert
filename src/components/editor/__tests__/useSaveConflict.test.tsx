// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { newPageTarget, PageConflictError } from '@/lib/pages/save-page'
import { useSaveConflict } from '../useSaveConflict'

afterEach(cleanup)

const target = () => newPageTarget('p1', { title: 'A', html_content: '', json_content: {}, updated_at: 't0' })

function setup(save: () => Promise<string>, page = target()) {
  const done = vi.fn()
  function Screen() {
    const { saveOrAsk, dialog } = useSaveConflict(page)
    return <>{dialog}<button onClick={() => { saveOrAsk(save).then(done, done) }}>save</button></>
  }
  render(<Screen />)
  return { done, page, click: () => fireEvent.click(screen.getByText('save')) }
}

describe('page modifiée dans un autre onglet', () => {
  it('attend le choix du client, puis enregistre seulement s’il garde sa version', async () => {
    const page = target()
    const save = vi.fn(async () => {
      if (page.accepted?.version === 't-ailleurs') return 'p1'
      page.conflict = { version: 't-ailleurs', key: '{}' }
      throw new PageConflictError()
    })
    const { done, click } = setup(save, page)
    click()
    await screen.findByRole('alertdialog')
    click() // enregistrement automatique pendant la question : une seule question
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1)
    expect(done).not.toHaveBeenCalled()
    expect(page.version).toBe('t0')

    fireEvent.click(screen.getByText('Garder celle-ci'))
    await vi.waitFor(() => expect(done.mock.calls).toEqual([['p1'], ['p1']]))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('une autre erreur est rendue telle quelle, sans question', async () => {
    const { done, click } = setup(async () => { throw new Error('réseau') })
    click()
    await vi.waitFor(() => expect(done).toHaveBeenCalledWith(new Error('réseau')))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
