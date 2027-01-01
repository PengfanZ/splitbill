/** Where the sidebar is a drawer, so swiping across the page makes sense. Matches the breakpoint in styles.css. */
export const PAGE_SWIPE_QUERY = '(max-width: 920px)'
/** Where dialogs are bottom sheets. Matches the breakpoint in styles.css. */
export const SHEET_DRAG_QUERY = '(max-width: 720px)'

/** 1 is right or down, -1 is left or up. */
export type DragDirection = 1 | -1

export type Drag = {
  /** How far the dragged thing can go, in pixels. */
  travel: number
  onMove: (distance: number) => void
  /** `finished` is false when the thing should return to where it was. */
  onEnd: (finished: boolean) => void
}

/** How far a finger moves before it is a drag or a scroll rather than a tap. */
const DECIDE_AFTER = 10
/** How much further it must move along the axis than across it to be a drag. */
const STRAIGHTNESS = 1.5
const FLICK_SPEED = 0.4
const FLICK_DISTANCE = 24
/** Only movement this recent, in milliseconds, counts toward a flick. */
const FLICK_WINDOW = 100
/** Phones use swipes from the edge of the screen to go back. */
const SCREEN_EDGE = 20
const NOT_THE_PAGE = 'input, textarea, select, .modal-backdrop, .select-menu-popover'

function startsPageSwipe(event: TouchEvent) {
  const x = event.touches[0].clientX
  // Someone who zoomed in needs sideways movement to look around the page.
  const zoomedIn = (window.visualViewport?.scale ?? 1) > 1.01
  return !zoomedIn
    && x >= SCREEN_EDGE
    && x <= window.innerWidth - SCREEN_EDGE
    && !(event.target as Element).closest(NOT_THE_PAGE)
}

/**
 * Follows one finger dragging along an axis. When a touch turns out to be a drag, `claim` says what it moves, or
 * null to leave it to an area further out. Taps and scrolling in the other direction are left to the browser.
 */
export function trackTouchDrag(area: HTMLElement | Document, { axis, claim }: {
  axis: 'x' | 'y'
  claim: (direction: DragDirection) => Drag | null
}): () => void {
  let origin: { x: number; y: number } | null = null
  let direction: DragDirection = 1
  let drag: Drag | null = null
  let distance = 0
  let recent: Array<{ at: number; distance: number }> = []

  const end = (finished: boolean) => {
    const ended = drag
    origin = null
    drag = null
    ended?.onEnd(finished)
  }

  const start = (event: TouchEvent) => {
    end(false)
    if (event.touches.length > 1 || (axis === 'x' && !startsPageSwipe(event))) return
    origin = { x: event.touches[0].clientX, y: event.touches[0].clientY }
  }

  const move = (event: TouchEvent) => {
    if (!origin) return
    const { clientX, clientY } = event.touches[0]
    const right = clientX - origin.x
    const down = clientY - origin.y
    const along = axis === 'x' ? right : down
    const across = axis === 'x' ? down : right

    if (!drag) {
      if (Math.hypot(right, down) < DECIDE_AFTER) return
      // A claimed drag is marked with preventDefault. A move that can't be prevented is already scrolling the page.
      const available = !event.defaultPrevented && event.cancelable && Math.abs(along) > Math.abs(across) * STRAIGHTNESS
      direction = along > 0 ? 1 : -1
      drag = available ? claim(direction) : null
      origin = drag ? { x: clientX, y: clientY } : null
      distance = 0
      recent = [{ at: event.timeStamp, distance }]
      if (drag) event.preventDefault()
      return
    }

    event.preventDefault()
    distance = Math.min(drag.travel, Math.max(0, along * direction))
    recent = [...recent.filter(sample => event.timeStamp - sample.at <= FLICK_WINDOW), { at: event.timeStamp, distance }]
    drag.onMove(distance)
  }

  const letGo = (event: TouchEvent) => {
    if (!drag) {
      origin = null
      return
    }
    const from = recent.find(sample => event.timeStamp - sample.at <= FLICK_WINDOW)
    const speed = from ? (distance - from.distance) / Math.max(1, event.timeStamp - from.at) : 0
    const flicked = speed >= FLICK_SPEED && distance >= FLICK_DISTANCE
    end(flicked || (speed > -FLICK_SPEED && distance >= drag.travel / 3))
  }

  const cancel = () => end(false)

  // The browser only waits for a listener that says it may stop the scroll.
  const options = { passive: false }
  const target: EventTarget = area
  target.addEventListener('touchstart', start as EventListener, { passive: true })
  target.addEventListener('touchmove', move as EventListener, options)
  target.addEventListener('touchend', letGo as EventListener)
  target.addEventListener('touchcancel', cancel)
  return () => {
    target.removeEventListener('touchstart', start as EventListener)
    target.removeEventListener('touchmove', move as EventListener)
    target.removeEventListener('touchend', letGo as EventListener)
    target.removeEventListener('touchcancel', cancel)
  }
}
