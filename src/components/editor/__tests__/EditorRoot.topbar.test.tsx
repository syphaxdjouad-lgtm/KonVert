// @vitest-environment jsdom
//
// QA bug B6 — at 390 px the topbar overflowed and "Sauvegarder" ended up off
// screen. On phones the device switcher moves into an overflow menu; the save
// button must stay a direct topbar child, never inside that menu.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import React from 'react'
import EditorRoot from '../EditorRoot'
import { useEditorStore } from '../store'

afterEach(cleanup)

beforeEach(() => {
  useEditorStore.setState({ device: 'desktop', panelOpen: false })
})

function renderEditor() {
  const onSave = vi.fn().mockResolvedValue(undefined)
  render(<EditorRoot defaultTemplateId="etec-blue" onSave={onSave} />)
  return { onSave }
}

describe('EditorRoot topbar (mobile overflow)', () => {
  it('keeps "Sauvegarder" in the topbar, outside the overflow menu', () => {
    renderEditor()
    const save = screen.getByRole('button', { name: /sauvegarder/i })
    expect(save.closest('header')).toBe(screen.getAllByRole('banner')[0])
    expect(save.closest('[role="menu"]')).toBeNull()
    expect(save.closest('.hidden')).toBeNull()

    const menu = screen.getByRole('menu', { hidden: true })
    expect(within(menu).queryByText(/sauvegarder/i)).toBeNull()
  })

  it('hides the inline device switcher below sm and shows the overflow button instead', () => {
    renderEditor()
    const more = screen.getByRole('button', { name: /plus d.actions/i })
    expect(more.className).toContain('sm:hidden')
    const tablet = screen.getByRole('button', { name: 'Tablette' })
    expect(tablet.closest('.hidden.sm\\:block')).not.toBeNull()
  })

  it('switches the preview device from the overflow menu', () => {
    renderEditor()
    const more = screen.getByRole('button', { name: /plus d.actions/i })
    fireEvent.click(more)
    expect(more.getAttribute('aria-expanded')).toBe('true')

    const items = screen.getAllByRole('menuitemradio')
    expect(items.map(i => i.textContent)).toEqual(['Aperçu bureau', 'Aperçu tablette', 'Aperçu mobile'])
    expect(items[0]?.getAttribute('aria-checked')).toBe('true')

    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Aperçu mobile' }))
    expect(useEditorStore.getState().device).toBe('mobile')
    expect(more.getAttribute('aria-expanded')).toBe('false')
  })
})
