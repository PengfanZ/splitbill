import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'

export type SelectMenuOption<Value extends string> = {
  value: Value
  label: string
  detail?: string
  leading?: ReactNode
  searchText?: string
  /** Options in a row with the same group share a heading. */
  group?: string
}

type MenuPosition = {
  left: number
  maxHeight: number
  top: number
  width: number
}

const MENU_MIN_WIDTH = { field: 220, compact: 320, inline: 280 }
const TRIGGER_GAP = 7
const VIEWPORT_PADDING = 12
const MENU_MAX_HEIGHT = 340
/** Room for a heading and a couple of options. With less than this on both sides, the menu covers its trigger. */
const MENU_MIN_HEIGHT = 200

/** The height that shows every option, even while the list is squeezed and scrolling. */
function fullMenuHeight(menu: HTMLElement) {
  const list = menu.querySelector('[role="listbox"]')!
  return menu.offsetHeight - list.clientHeight + list.scrollHeight
}

/** Opens below the trigger, or above it when the menu only fits there, and never past the edge of the screen. */
function placeVertically(trigger: DOMRect, menuHeight: number) {
  const roomBelow = window.innerHeight - trigger.bottom - TRIGGER_GAP - VIEWPORT_PADDING
  const roomAbove = trigger.top - TRIGGER_GAP - VIEWPORT_PADDING
  const opensAbove = Math.min(menuHeight, MENU_MAX_HEIGHT) > roomBelow && roomAbove > roomBelow
  const maxHeight = Math.min(
    MENU_MAX_HEIGHT,
    window.innerHeight - VIEWPORT_PADDING * 2,
    Math.max(opensAbove ? roomAbove : roomBelow, MENU_MIN_HEIGHT),
  )
  const height = Math.min(menuHeight, maxHeight)
  const top = opensAbove ? trigger.top - TRIGGER_GAP - height : trigger.bottom + TRIGGER_GAP
  return {
    maxHeight,
    top: Math.max(VIEWPORT_PADDING, Math.min(top, window.innerHeight - VIEWPORT_PADDING - height)),
  }
}

export function SelectMenu<Value extends string>({
  align = 'start',
  ariaLabel,
  autoFocus = false,
  className = '',
  description,
  footerAction,
  menuLabel,
  onChange,
  options,
  renderValue,
  title,
  value,
  variant = 'field',
}: {
  align?: 'start' | 'end'
  ariaLabel: string
  autoFocus?: boolean
  className?: string
  description?: string
  footerAction?: { label: string; icon?: ReactNode; onClick: () => void }
  menuLabel: string
  onChange: (value: Value) => void
  options: ReadonlyArray<SelectMenuOption<Value>>
  renderValue?: (option: SelectMenuOption<Value>) => ReactNode
  title?: string
  value: Value
  /** `inline` is a small borderless trigger for use beside text or an amount. */
  variant?: 'field' | 'compact' | 'inline'
}) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [position, setPosition] = useState<MenuPosition | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const typeaheadRef = useRef('')
  const typeaheadTimerRef = useRef<number | null>(null)
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === value))
  const selectedOption = options[selectedIndex]
  const positioned = position !== null

  const updatePosition = useCallback(() => {
    const menu = menuRef.current!
    const rect = triggerRef.current!.getBoundingClientRect()
    const preferredWidth = Math.max(rect.width, MENU_MIN_WIDTH[variant])
    const width = Math.min(preferredWidth, window.innerWidth - VIEWPORT_PADDING * 2)
    const left = align === 'end'
      ? rect.right - preferredWidth
      : Math.min(rect.left, window.innerWidth - preferredWidth - VIEWPORT_PADDING)
    // The heading wraps to the menu's width, so apply it before measuring the height.
    menu.style.width = `${width}px`
    setPosition({
      left: Math.max(VIEWPORT_PADDING, left),
      width,
      ...placeVertically(rect, fullMenuHeight(menu)),
    })
  }, [align, variant])

  const close = useCallback((restoreFocus = false) => {
    setOpen(false)
    setPosition(null)
    typeaheadRef.current = ''
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  const openMenu = useCallback((index = selectedIndex) => {
    setActiveIndex(index)
    setOpen(true)
  }, [selectedIndex])

  useLayoutEffect(() => {
    if (open) updatePosition()
  }, [open, updatePosition])

  // Focus waits for the final position, so the browser scrolls the option into view within the menu's final height.
  useLayoutEffect(() => {
    if (!positioned) return
    menuRef.current!.querySelectorAll<HTMLButtonElement>('[role="option"]')[activeIndex]?.focus()
  }, [activeIndex, positioned])

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) close()
    }
    const handleViewportChange = () => updatePosition()
    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('scroll', handleViewportChange, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('resize', handleViewportChange)
      window.removeEventListener('scroll', handleViewportChange, true)
    }
  }, [close, open, updatePosition])

  useEffect(() => () => {
    if (typeaheadTimerRef.current !== null) window.clearTimeout(typeaheadTimerRef.current)
  }, [])

  const select = (option: SelectMenuOption<Value>) => {
    onChange(option.value)
    close(true)
  }

  const findTypeaheadMatch = (query: string) => {
    const normalized = query.toLocaleLowerCase()
    return options.findIndex(option =>
      (option.searchText ?? `${option.label} ${option.detail ?? ''}`).toLocaleLowerCase().startsWith(normalized),
    )
  }

  const handleOptionKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(true)
      return
    }
    if (event.key === 'Tab') {
      if (footerAction && !event.shiftKey && !(event.target as HTMLElement).closest('[data-select-footer]')) {
        event.preventDefault()
        menuRef.current?.querySelector<HTMLButtonElement>('[data-select-footer]')?.focus()
        return
      }
      close()
      return
    }
    if ((event.target as HTMLElement).closest('[data-select-footer]')) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      if (event.key === 'Home') setActiveIndex(0)
      else if (event.key === 'End') setActiveIndex(options.length - 1)
      else setActiveIndex(current => event.key === 'ArrowDown'
        ? (current + 1) % options.length
        : (current - 1 + options.length) % options.length)
      return
    }
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return
    typeaheadRef.current += event.key
    const match = findTypeaheadMatch(typeaheadRef.current)
    if (match >= 0) setActiveIndex(match)
    if (typeaheadTimerRef.current !== null) window.clearTimeout(typeaheadTimerRef.current)
    typeaheadTimerRef.current = window.setTimeout(() => {
      typeaheadRef.current = ''
    }, 500)
  }

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      close(true)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      openMenu(event.key === 'ArrowDown' ? selectedIndex : Math.max(0, selectedIndex - 1))
    }
  }

  if (!selectedOption) return null

  const renderOption = (option: SelectMenuOption<Value>) => {
    const index = options.indexOf(option)
    const selected = option.value === value
    return (
      <button
        type="button"
        role="option"
        aria-label={option.label}
        aria-selected={selected}
        className={`select-menu-option${selected ? ' select-menu-option--selected' : ''}`}
        key={option.value}
        tabIndex={index === activeIndex ? 0 : -1}
        onClick={() => select(option)}
        onFocus={() => setActiveIndex(index)}
      >
        {option.leading ? <span className="select-menu-option-leading">{option.leading}</span> : null}
        <span className="select-menu-option-copy">
          <b>{option.label}</b>
          {option.detail ? <small>{option.detail}</small> : null}
        </span>
        {selected ? <Check size={17} aria-hidden="true" /> : null}
      </button>
    )
  }
  const groups = [...new Set(options.map(option => option.group))]

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`select-menu-trigger select-menu-trigger--${variant}${className ? ` ${className}` : ''}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        value={value}
        autoFocus={autoFocus}
        onClick={() => open ? close() : openMenu()}
        onKeyDown={handleTriggerKeyDown}
      >
        {renderValue ? renderValue(selectedOption) : (
          <>
            {selectedOption.leading ? <span className="select-menu-leading">{selectedOption.leading}</span> : null}
            <span className="select-menu-value">
              <b>{selectedOption.label}</b>
              {selectedOption.detail ? <small>{selectedOption.detail}</small> : null}
            </span>
          </>
        )}
        <ChevronDown className={open ? 'select-menu-chevron select-menu-chevron--open' : 'select-menu-chevron'} size={16} aria-hidden="true" />
      </button>
      {open ? createPortal(
        <div
          ref={menuRef}
          className={`select-menu-popover select-menu-popover--${variant}`}
          style={position ? { ...position, visibility: 'visible' } : { visibility: 'hidden' }}
          onKeyDown={handleOptionKeyDown}
        >
          {title || description ? (
            <div className="select-menu-heading">
              {title ? <span>{title}</span> : null}
              {description ? <small>{description}</small> : null}
            </div>
          ) : null}
          <div className="select-menu-options" role="listbox" aria-label={menuLabel}>
            {groups.map(group => {
              const grouped = options.filter(option => option.group === group).map(renderOption)
              return group === undefined ? grouped : (
                <div className="select-menu-group" role="group" aria-label={group} key={group}>
                  <span aria-hidden="true">{group}</span>
                  {grouped}
                </div>
              )
            })}
          </div>
          {footerAction ? <button type="button" data-select-footer className="select-menu-footer" onClick={() => { close(); footerAction.onClick() }}>{footerAction.icon}{footerAction.label}</button> : null}
        </div>,
        document.body,
      ) : null}
    </>
  )
}
