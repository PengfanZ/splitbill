import { act } from '@testing-library/react'

export type TouchPoint = { x: number; y: number }

/** Sends one touch event. `at` is its time in milliseconds, which decides whether a drag counts as a flick. */
export function touch(
  target: Element,
  type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
  points: TouchPoint[],
  { at = 0, cancelable = true }: { at?: number; cancelable?: boolean } = {},
): Event {
  const event = new Event(type, { bubbles: true, cancelable })
  Object.defineProperties(event, {
    touches: { value: points.map(({ x, y }) => ({ clientX: x, clientY: y })) },
    timeStamp: { value: at },
  })
  act(() => { target.dispatchEvent(event) })
  return event
}

/** Drags one finger from one point to another in small steps. Slow by default, so only the distance counts. */
export function swipe(
  target: Element,
  from: TouchPoint,
  to: TouchPoint,
  { duration = 2000, release = true }: { duration?: number; release?: boolean } = {},
) {
  const steps = 20
  touch(target, 'touchstart', [from])
  for (let step = 1; step <= steps; step += 1) {
    const progress = step / steps
    touch(target, 'touchmove', [{
      x: from.x + (to.x - from.x) * progress,
      y: from.y + (to.y - from.y) * progress,
    }], { at: duration * progress })
  }
  if (release) touch(target, 'touchend', [], { at: duration })
}

/** Answers media queries as a screen of this width would. */
export function setScreenWidth(width: number) {
  const matchMedia = window.matchMedia
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => {
      const limit = /max-width: (\d+)px/.exec(query)
      return { ...matchMedia(query), matches: limit ? width <= Number(limit[1]) : false }
    },
  })
  return () => Object.defineProperty(window, 'matchMedia', { configurable: true, value: matchMedia })
}
