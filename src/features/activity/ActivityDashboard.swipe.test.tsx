import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { trackTouchDrag } from '../../components/touchDrag'
import { CURRENT_USER } from '../../domain/members'
import type { ActivityGroup, Expense, Member } from '../../domain/models'
import { LocalizationProvider } from '../../i18n/LocalizationContext'
import { setScreenWidth, swipe, touch } from '../../test/touch'
import { GroupDashboard } from './ActivityDashboard'

const maya: Member = { id: 'maya', name: 'Maya', initials: 'M', color: '#abc' }
const trip: ActivityGroup = { id: 'trip', name: 'Tokyo trip', emoji: '✈', memberIds: ['me', 'maya'], currency: 'USD' }
const dinner: Expense = { id: 'dinner', groupId: 'trip', title: 'Dinner', amount: 40, payerId: 'me', splitMethod: 'equal', shares: { me: 20, maya: 20 }, createdAt: '2026-12-20T12:00:00.000Z' }

let restoreScreen: () => void
const scrollIntoView = vi.fn()
const onCategorySummaryOpen = vi.fn()

function setup() {
  const { container } = render(<LocalizationProvider>
    <GroupDashboard group={trip} members={[CURRENT_USER, maya]} expenses={[dinner]} query="" activityFeedback={null} onEditExpense={vi.fn()} onCategorySummaryOpen={onCategorySummaryOpen} />
  </LocalizationProvider>)
  const page = container.querySelector<HTMLElement>('.dashboard')!
  const panel = container.querySelector<HTMLElement>('.dashboard-panel')!
  const rail = container.querySelector<HTMLElement>('.activity-rail')!
  for (const element of [panel, rail]) Object.defineProperty(element, 'offsetWidth', { value: 300 })
  return { page, panel, rail }
}

const selected = () => screen.getAllByRole('tab', { selected: true }).map(tab => tab.textContent)
const left = (target: Element) => swipe(target, { x: 330, y: 400 }, { x: 180, y: 400 })
const right = (target: Element) => swipe(target, { x: 60, y: 400 }, { x: 210, y: 400 })

beforeEach(() => {
  restoreScreen = setScreenWidth(390)
  // jsdom has no layout, so it can't scroll.
  Element.prototype.scrollIntoView = scrollIntoView
})
afterEach(() => {
  restoreScreen()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  vi.clearAllMocks()
})

describe('swiping between tabs', () => {
  it('moves one tab at a time and stops at both ends', () => {
    const { page } = setup()
    left(page)
    expect(selected()).toEqual(['Balances'])
    left(page)
    expect(selected()).toEqual(['Categories'])
    expect(onCategorySummaryOpen).toHaveBeenCalledOnce()
    left(page)
    expect(selected()).toEqual(['Categories'])
    right(page)
    expect(selected()).toEqual(['Balances'])
    right(page)
    expect(selected()).toEqual(['Expenses'])
  })

  it('leaves a right swipe on Expenses for the activity list', () => {
    const openList = vi.fn(() => null)
    const stop = trackTouchDrag(document, { axis: 'x', claim: openList })
    const { page } = setup()
    left(page)
    right(page)
    expect(openList).not.toHaveBeenCalled()
    right(page)
    expect(openList).toHaveBeenCalledExactlyOnceWith(1)
    expect(selected()).toEqual(['Expenses'])
    stop()
  })

  it('nudges the open tab with the finger and puts it back after a short swipe', () => {
    const { page, panel, rail } = setup()
    touch(page, 'touchstart', [{ x: 330, y: 400 }])
    touch(page, 'touchmove', [{ x: 310, y: 400 }], { at: 100 })
    touch(page, 'touchmove', [{ x: 250, y: 400 }], { at: 1000 })
    expect(panel.style.transform).toBe('translateX(-20px)')
    expect(Number(panel.style.opacity)).toBeLessThan(1)
    expect(rail.style.transform).toBe('')

    touch(page, 'touchend', [], { at: 2000 })
    expect(panel.style.cssText).toBe('')
    expect(selected()).toEqual(['Expenses'])
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('moves the balances while they are the open tab', () => {
    const { page, panel, rail } = setup()
    left(page)
    swipe(page, { x: 60, y: 400 }, { x: 120, y: 400 }, { release: false })
    expect(rail.style.transform).toMatch(/^translateX\(\d+px\)$/)
    expect(panel.style.transform).toBe('')
  })

  it('brings the tabs back on screen after a swipe far down a long list', () => {
    const { page } = setup()
    left(page)
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' })
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('tablist'))
  })

  it('slides the new tab in from the side it was on, but only after a swipe', async () => {
    const { page } = setup()
    left(page)
    expect(page).toHaveClass('dashboard--from-right')
    right(page)
    expect(page).toHaveClass('dashboard--from-left')
    await userEvent.click(screen.getByRole('tab', { name: 'Categories' }))
    expect(page).not.toHaveClass('dashboard--from-left')
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
  })

  it('skips Balances where they sit beside the list and have no tab', () => {
    const { page } = setup()
    screen.getByRole('tab', { name: 'Balances' }).style.display = 'none'
    left(page)
    expect(selected()).toEqual(['Categories'])
    right(page)
    expect(selected()).toEqual(['Expenses'])
  })

  it('does nothing on wide screens', () => {
    restoreScreen()
    restoreScreen = setScreenWidth(1280)
    const { page } = setup()
    left(page)
    expect(selected()).toEqual(['Expenses'])
  })
})
