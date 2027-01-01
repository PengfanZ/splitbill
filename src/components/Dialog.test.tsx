import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setScreenWidth, swipe, touch } from '../test/touch'
import { ModalShell } from './Dialog'

function DialogHarness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Open dialog</button>
      {open ? (
        <ModalShell
          eyebrow="Details"
          title="Accessible dialog"
          description="A shared dialog description."
          onClose={() => setOpen(false)}
          mobilePlacement="center"
          size="wide"
          bodyClassName="custom-body"
        >
          <input aria-label="First field" autoFocus />
          <button>Last action</button>
        </ModalShell>
      ) : null}
    </>
  )
}

describe('ModalShell', () => {
  it('manages initial focus, traps focus, closes on Escape, and restores the opener', async () => {
    const user = userEvent.setup()
    render(<DialogHarness />)
    const opener = screen.getByRole('button', { name: 'Open dialog' })

    await user.click(opener)
    const dialog = screen.getByRole('dialog', { name: 'Accessible dialog' })
    const first = screen.getByRole('textbox', { name: 'First field' })
    const last = screen.getByRole('button', { name: 'Last action' })
    const close = screen.getByRole('button', { name: 'Close' })
    expect(dialog).toHaveClass('modal--wide')
    expect(dialog).toHaveAttribute('aria-describedby')
    expect(dialog.querySelector('.custom-body')).toBeInTheDocument()
    expect(first).toHaveFocus()

    last.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(close).toHaveFocus()
    close.focus()
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()
    first.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(first).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(dialog).toBeVisible()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('keeps clicks inside, dismisses from the backdrop and close control', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { container } = render(
      <ModalShell title="Dismissible" onClose={onClose}>
        <button>Inside</button>
      </ModalShell>,
    )

    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.mouseDown(container.querySelector('.modal-backdrop')!)
    expect(onClose).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('focuses the dialog itself when it has no controls and remains non-dismissible', () => {
    const { container } = render(
      <ModalShell title="Required">
        <span>Read this first</span>
      </ModalShell>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Required' })
    expect(dialog).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(dialog).toHaveFocus()
    fireEvent.mouseDown(container.querySelector('.modal-backdrop')!)
    expect(dialog).toBeVisible()
  })
})

describe('dragging a bottom sheet closed', () => {
  let restoreScreen: () => void

  beforeEach(() => {
    vi.useFakeTimers()
    restoreScreen = setScreenWidth(390)
  })
  afterEach(() => {
    restoreScreen()
    vi.useRealTimers()
  })

  function setup({ dragToClose = true, onClose }: { dragToClose?: boolean; onClose?: () => void }) {
    render(<ModalShell title="Share activity" onClose={onClose} dragToClose={dragToClose}><p>Choices</p></ModalShell>)
    const sheet = screen.getByRole('dialog')
    Object.defineProperty(sheet, 'offsetHeight', { value: 600 })
    return { sheet, title: screen.getByRole('heading', { name: 'Share activity' }) }
  }
  const drag = (title: Element, distance: number) => swipe(title, { x: 200, y: 200 }, { x: 200, y: 200 + distance })

  it('follows the finger, then slides out and closes', () => {
    const onClose = vi.fn()
    const { sheet, title } = setup({ onClose })

    touch(title, 'touchstart', [{ x: 200, y: 200 }])
    touch(title, 'touchmove', [{ x: 200, y: 215 }], { at: 100 })
    touch(title, 'touchmove', [{ x: 200, y: 465 }], { at: 1000 })
    expect(sheet.style.transform).toBe('translateY(250px)')
    touch(title, 'touchend', [], { at: 2000 })
    expect(sheet.style.transform).toBe('translateY(calc(100% + 24px))')
    expect(onClose).not.toHaveBeenCalled()

    // It is already on its way out, so it can't be caught again.
    drag(title, 50)
    expect(sheet.style.transform).toBe('translateY(calc(100% + 24px))')
    vi.runAllTimers()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('returns after a short drag and ignores drags up', () => {
    const onClose = vi.fn()
    const { sheet, title } = setup({ onClose })
    drag(title, 100)
    expect(sheet.style.cssText).toBe('')
    drag(title, -150)
    vi.runAllTimers()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('leaves the content free to scroll', () => {
    const onClose = vi.fn()
    setup({ onClose })
    drag(screen.getByText('Choices'), 400)
    vi.runAllTimers()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('keeps forms open, so nothing typed is lost', () => {
    const onClose = vi.fn()
    const { sheet, title } = setup({ onClose, dragToClose: false })
    drag(title, 400)
    vi.runAllTimers()
    expect(sheet).not.toHaveClass('modal--draggable')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('stays when it can not be closed', () => {
    const { sheet, title } = setup({})
    drag(title, 400)
    expect(sheet.style.cssText).toBe('')
  })

  it('stays on wide screens, where dialogs are not sheets', () => {
    restoreScreen()
    restoreScreen = setScreenWidth(1280)
    const onClose = vi.fn()
    const { title } = setup({ onClose })
    drag(title, 400)
    vi.runAllTimers()
    expect(onClose).not.toHaveBeenCalled()
  })
})
