import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SelectMenu, type SelectMenuOption } from './SelectMenu'

type Choice = 'alpha' | 'beta' | 'gamma'

const options: ReadonlyArray<SelectMenuOption<Choice>> = [
  { value: 'alpha', label: 'Alpha', detail: 'First', leading: 'A' },
  { value: 'beta', label: 'Beta', detail: 'Second', leading: 'B', searchText: 'Bravo' },
  { value: 'gamma', label: 'Gamma' },
]

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** jsdom has no layout: place the trigger and give the menu a height of `menuHeight` with every option showing. */
function mockLayout({ triggerTop, menuHeight }: { triggerTop: number; menuHeight: number }) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(32, triggerTop, 326, 47))
  // The list is currently squeezed to 40px inside a 100px menu; its options need the rest.
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(40)
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(menuHeight - 60)
}

async function openMenuAt(layout: { triggerTop: number; menuHeight: number }, viewportHeight = 664) {
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(viewportHeight)
  mockLayout(layout)
  render(<SelectMenu value="beta" options={options} onChange={vi.fn()} ariaLabel="Choose item" menuLabel="Items" />)
  await userEvent.setup().click(screen.getByRole('button', { name: 'Choose item' }))
  return screen.getByRole('listbox').parentElement
}

describe('SelectMenu', () => {
  it('puts options under group headings and still moves through them in order', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<SelectMenu value="beta" variant="inline" options={[
      { value: 'alpha', label: 'Alpha', group: 'Recent' },
      { value: 'beta', label: 'Beta', group: 'Recent' },
      { value: 'gamma', label: 'Gamma', group: 'More' },
    ]} onChange={onChange} ariaLabel="Choose item" menuLabel="Items" />)
    await user.click(screen.getByRole('button', { name: 'Choose item' }))
    expect(within(screen.getByRole('group', { name: 'Recent' })).getAllByRole('option').map(option => option.textContent)).toEqual(['Alpha', 'Beta'])
    expect(within(screen.getByRole('group', { name: 'More' })).getAllByRole('option')).toHaveLength(1)
    expect(screen.getByText('More')).toBeVisible()
    expect(screen.getByRole('option', { name: 'Beta' })).toHaveFocus()
    await user.keyboard('{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledExactlyOnceWith('gamma')
  })
  it('offers a keyboard accessible footer action without selecting a value', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const manage = vi.fn()
    render(<SelectMenu value="alpha" options={options} onChange={onChange} ariaLabel="Category" menuLabel="Categories" footerAction={{ label: 'Manage categories', onClick: manage }} />)
    await user.click(screen.getByRole('button', { name: 'Category' }))
    await user.tab()
    expect(screen.getByRole('button', { name: 'Manage categories' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(manage).toHaveBeenCalledOnce()
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
  it('renders its value, heading, portal options, and selects with restored focus', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <SelectMenu
        value="alpha"
        options={options}
        onChange={onChange}
        ariaLabel="Choose item"
        menuLabel="Items"
        title="Available items"
        description="Pick one."
        className="custom-select"
      />,
    )

    const trigger = screen.getByRole('button', { name: 'Choose item' })
    expect(trigger).toHaveClass('custom-select')
    expect(trigger).toHaveValue('alpha')
    expect(trigger).toHaveTextContent('Alpha')
    expect(trigger).toHaveTextContent('First')
    await user.click(trigger)
    expect(screen.getByRole('listbox', { name: 'Items' })).toBeVisible()
    expect(screen.getByText('Available items')).toBeVisible()
    expect(screen.getByText('Pick one.')).toBeVisible()
    expect(screen.getByRole('option', { name: 'Alpha' })).toHaveAttribute('aria-selected', 'true')

    await user.click(screen.getByRole('option', { name: 'Beta' }))
    expect(onChange).toHaveBeenCalledWith('beta')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('supports arrow, boundary, Escape, Tab, and typeahead keyboard behavior', () => {
    vi.useFakeTimers()
    render(
      <SelectMenu
        value="beta"
        options={options}
        onChange={vi.fn()}
        ariaLabel="Keyboard item"
        menuLabel="Keyboard items"
      />,
    )
    const trigger = screen.getByRole('button', { name: 'Keyboard item' })

    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: 'Beta' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: 'Gamma' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: 'Alpha' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowUp' })
    expect(screen.getByRole('option', { name: 'Gamma' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Home' })
    expect(screen.getByRole('option', { name: 'Alpha' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'End' })
    expect(screen.getByRole('option', { name: 'Gamma' })).toHaveFocus()

    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'b' })
    expect(screen.getByRole('option', { name: 'Beta' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'z' })
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'x', ctrlKey: true })
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'x', metaKey: true })
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'x', altKey: true })
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' })
    act(() => vi.advanceTimersByTime(500))
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'a' })
    expect(screen.getByRole('option', { name: 'Alpha' })).toHaveFocus()
    act(() => vi.advanceTimersByTime(500))
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Tab' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    fireEvent.keyDown(trigger, { key: 'ArrowUp' })
    expect(screen.getByRole('listbox')).toBeVisible()
    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    fireEvent.keyDown(trigger, { key: 'Escape' })
  })

  it('closes outside, stays open inside, and repositions with viewport changes', async () => {
    const user = userEvent.setup()
    const getBoundingClientRect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      bottom: 140,
      height: 44,
      left: 900,
      right: 1000,
      top: 96,
      width: 100,
      x: 900,
      y: 96,
      toJSON: () => ({}),
    })
    render(
      <SelectMenu
        value="alpha"
        options={options}
        onChange={vi.fn()}
        ariaLabel="Compact item"
        menuLabel="Compact items"
        variant="compact"
        align="end"
      />,
    )
    const trigger = screen.getByRole('button', { name: 'Compact item' })
    await user.click(trigger)
    const listbox = screen.getByRole('listbox')
    expect(listbox.parentElement).toHaveClass('select-menu-popover--compact')
    expect(listbox.parentElement).toHaveStyle({ top: '147px', width: '320px' })

    fireEvent.mouseDown(screen.getByRole('option', { name: 'Alpha' }))
    expect(listbox).toBeVisible()
    fireEvent.resize(window)
    fireEvent.scroll(window)
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    await user.click(trigger)
    await user.click(trigger)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    getBoundingClientRect.mockRestore()
  })

  it('opens below its trigger when the whole menu fits there', async () => {
    expect(await openMenuAt({ triggerTop: 300, menuHeight: 200 })).toHaveStyle({ top: '354px' })
  })

  it('opens above a trigger near the bottom of the screen, resting just over it', async () => {
    // 478 - 7px gap - 260px menu
    expect(await openMenuAt({ triggerTop: 478, menuHeight: 260 })).toHaveStyle({ top: '211px', visibility: 'visible' })
    expect(screen.getByRole('option', { name: 'Beta' })).toHaveFocus()
  })

  it('shrinks to the roomier side when the menu fits on neither', async () => {
    // 235px above and 247px below, each less the 7px gap and 12px screen margin
    const below = await openMenuAt({ triggerTop: 254, menuHeight: 500 }, 560)
    expect(below).toHaveStyle({ top: '308px', maxHeight: '240px' })
  })

  it('covers its trigger rather than leaving the screen when neither side has usable room', async () => {
    // A phone on its side: about 120px on each side of the trigger.
    const menu = await openMenuAt({ triggerTop: 140, menuHeight: 400 }, 330)
    expect(menu).toHaveStyle({ top: '118px', maxHeight: '200px' })
  })

  it('measures afresh each time it opens', async () => {
    const user = userEvent.setup()
    await openMenuAt({ triggerTop: 478, menuHeight: 260 })
    await user.keyboard('{Escape}')
    vi.restoreAllMocks()
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(664)
    mockLayout({ triggerTop: 100, menuHeight: 260 })
    await user.click(screen.getByRole('button', { name: 'Choose item' }))
    expect(screen.getByRole('listbox').parentElement).toHaveStyle({ top: '154px' })
  })

  it('supports a custom trigger and renders nothing for an empty option list', () => {
    const { rerender } = render(
      <SelectMenu
        value="alpha"
        options={options}
        onChange={vi.fn()}
        ariaLabel="Custom item"
        menuLabel="Custom items"
        renderValue={option => <strong>Selected: {option.label}</strong>}
      />,
    )
    expect(screen.getByRole('button', { name: 'Custom item' })).toHaveTextContent('Selected: Alpha')

    rerender(
      <SelectMenu
        value="alpha"
        options={[]}
        onChange={vi.fn()}
        ariaLabel="Empty item"
        menuLabel="Empty items"
      />,
    )
    expect(screen.queryByRole('button', { name: 'Empty item' })).not.toBeInTheDocument()
  })

  it('renders heading fields independently', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <SelectMenu
        value="alpha"
        options={options}
        onChange={vi.fn()}
        ariaLabel="Title item"
        menuLabel="Title items"
        title="Title only"
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Title item' }))
    expect(screen.getByText('Title only')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Title item' }))

    rerender(
      <SelectMenu
        value="alpha"
        options={options}
        onChange={vi.fn()}
        ariaLabel="Description item"
        menuLabel="Description items"
        description="Description only"
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Description item' }))
    expect(screen.getByText('Description only')).toBeVisible()
  })
})
