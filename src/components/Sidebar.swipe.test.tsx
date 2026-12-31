import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalizationProvider } from '../i18n/LocalizationContext'
import { setScreenWidth, swipe, touch } from '../test/touch'
import { Sidebar } from './AppShell'

let restoreScreen: () => void

function renderSidebar() {
  const nothing = () => {}
  const { container } = render(<LocalizationProvider>
    <Sidebar groups={[]} selectedId={null} onSelect={nothing} onCreate={nothing} onJoin={nothing} onShowChangelog={nothing} onSendFeedback={nothing} onShowAgentGuide={nothing} onDelete={nothing} onReset={nothing} />
    <main>Page</main>
  </LocalizationProvider>)
  const sidebar = container.querySelector<HTMLElement>('.sidebar')!
  Object.defineProperty(sidebar, 'offsetWidth', { value: 300 })
  return { sidebar, page: screen.getByText('Page'), backdrop: () => container.querySelector<HTMLElement>('.backdrop') }
}

beforeEach(() => { restoreScreen = setScreenWidth(390) })
afterEach(() => {
  restoreScreen()
  vi.restoreAllMocks()
})

describe('swiping the activity list', () => {
  it('opens when swiped right and closes when swiped left', () => {
    const { sidebar, page, backdrop } = renderSidebar()

    swipe(page, { x: 60, y: 300 }, { x: 200, y: 300 })
    expect(sidebar).toHaveClass('sidebar--open')
    expect(backdrop()).toBeInTheDocument()

    swipe(backdrop()!, { x: 350, y: 300 }, { x: 200, y: 300 })
    expect(sidebar).not.toHaveClass('sidebar--open')
    expect(backdrop()).not.toBeInTheDocument()
  })

  it('follows the finger while the page behind it dims, then slides back after a short swipe', () => {
    const { sidebar, page, backdrop } = renderSidebar()

    touch(page, 'touchstart', [{ x: 60, y: 300 }])
    touch(page, 'touchmove', [{ x: 75, y: 300 }], { at: 100 })
    touch(page, 'touchmove', [{ x: 150, y: 300 }], { at: 1000 })
    expect(sidebar.style.transform).toBe('translateX(-75%)')
    expect(sidebar.style.transition).toBe('none')
    expect(backdrop()!.style.opacity).toBe('0.25')

    touch(page, 'touchend', [], { at: 2000 })
    expect(sidebar).not.toHaveClass('sidebar--open')
    expect(sidebar.style.transform).toBe('')
    expect(backdrop()).not.toBeInTheDocument()
  })

  it('follows the finger closed', () => {
    const { sidebar, page, backdrop } = renderSidebar()
    swipe(page, { x: 60, y: 300 }, { x: 200, y: 300 })

    touch(sidebar, 'touchstart', [{ x: 250, y: 300 }])
    touch(sidebar, 'touchmove', [{ x: 235, y: 300 }], { at: 100 })
    touch(sidebar, 'touchmove', [{ x: 175, y: 300 }], { at: 1000 })
    expect(parseFloat(sidebar.style.transform.slice('translateX('.length))).toBeCloseTo(-20)
    expect(backdrop()!.style.opacity).toBe('0.8')

    touch(sidebar, 'touchend', [], { at: 2000 })
    expect(sidebar).toHaveClass('sidebar--open')
    expect(backdrop()!.style.opacity).toBe('')
  })

  it('ignores swipes that would not change anything', () => {
    const { sidebar, page } = renderSidebar()
    swipe(page, { x: 300, y: 300 }, { x: 60, y: 300 })
    expect(sidebar).not.toHaveClass('sidebar--open')
    swipe(page, { x: 60, y: 300 }, { x: 200, y: 300 })
    swipe(sidebar, { x: 60, y: 300 }, { x: 200, y: 300 })
    expect(sidebar).toHaveClass('sidebar--open')
  })

  it('stays put on wide screens, where the list is always visible', () => {
    restoreScreen()
    restoreScreen = setScreenWidth(1280)
    const { sidebar, page } = renderSidebar()
    swipe(page, { x: 60, y: 300 }, { x: 300, y: 300 })
    expect(sidebar).not.toHaveClass('sidebar--open')
  })
})
