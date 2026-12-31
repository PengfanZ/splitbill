import {
  useEffect,
  useId,
  useRef,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { X } from 'lucide-react'
import { useLocalization } from '../i18n/LocalizationContext'
import { IconButton } from './Button'
import { SHEET_DRAG_QUERY, trackTouchDrag } from './touchDrag'

/** How long a sheet takes to slide off the screen. Matches the transition in styles.css. */
const SHEET_EXIT_MS = 200

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function ModalShell({
  bodyClassName = '',
  children,
  description,
  dragToClose = false,
  eyebrow,
  mobilePlacement = 'sheet',
  onClose,
  size = 'standard',
  title,
}: {
  bodyClassName?: string
  children: ReactNode
  description?: string
  /** Lets people on phones drag the sheet down to close it. Leave it off for forms, which would lose what was typed. */
  dragToClose?: boolean
  eyebrow?: string
  mobilePlacement?: 'sheet' | 'center'
  onClose?: () => void
  size?: 'standard' | 'wide'
  title: string
}) {
  const { t } = useLocalization()
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLElement>(null)
  const headerRef = useRef<HTMLElement>(null)
  const closeRef = useRef(onClose)
  const previouslyFocusedRef = useRef(document.activeElement as HTMLElement | null)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const dialog = dialogRef.current!
    const previouslyFocused = previouslyFocusedRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    const activeInsideDialog = document.activeElement instanceof HTMLElement && dialog.contains(document.activeElement)
      ? document.activeElement
      : null
    const requestedFocus = activeInsideDialog ?? focusable.find(element => element.autofocus)
    ;(requestedFocus ?? focusable[0] ?? dialog).focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && closeRef.current) {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return

      const available = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
      if (!available.length) {
        event.preventDefault()
        dialog.focus()
        return
      }
      const first = available[0]
      const last = available[available.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previouslyFocused?.focus()
    }
  }, [])

  useEffect(() => {
    if (!dragToClose) return
    const sheet = dialogRef.current!
    let leaving: number | undefined
    const stop = trackTouchDrag(headerRef.current!, {
      axis: 'y',
      claim: direction => {
        const close = closeRef.current
        if (direction === -1 || leaving || !close || !window.matchMedia(SHEET_DRAG_QUERY).matches) return null
        sheet.style.transition = 'none'
        return {
          travel: sheet.offsetHeight,
          onMove: distance => { sheet.style.transform = `translateY(${distance}px)` },
          onEnd: finished => {
            sheet.style.transition = ''
            sheet.style.transform = finished ? 'translateY(calc(100% + 24px))' : ''
            if (finished) leaving = window.setTimeout(close, SHEET_EXIT_MS)
          },
        }
      },
    })
    return () => {
      stop()
      window.clearTimeout(leaving)
    }
  }, [dragToClose])

  const dismissBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (onClose && event.currentTarget === event.target) onClose()
  }

  return (
    <div
      className={`modal-backdrop modal-backdrop--${mobilePlacement}`}
      role="presentation"
      onMouseDown={dismissBackdrop}
    >
      <section
        ref={dialogRef}
        className={`modal modal--${size}${dragToClose ? ' modal--draggable' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
      >
        <header ref={headerRef} className="modal-header">
          <div>
            {eyebrow ? <span>{eyebrow}</span> : null}
            <h2 id={titleId}>{title}</h2>
            {description ? <p id={descriptionId}>{description}</p> : null}
          </div>
          {onClose ? (
            <IconButton className="dialog-close" label={t('common.close')} onClick={onClose}>
              <X size={20} />
            </IconButton>
          ) : null}
        </header>
        <div className={`modal-body${bodyClassName ? ` ${bodyClassName}` : ''}`}>{children}</div>
      </section>
    </div>
  )
}
