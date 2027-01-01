import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { swipe, touch } from '../test/touch'
import { trackTouchDrag, type Drag, type DragDirection } from './touchDrag'

const stops: Array<() => void> = []

function track(area: HTMLElement | Document, axis: 'x' | 'y' = 'x', travel = 300) {
  const drag = { travel, onMove: vi.fn<Drag['onMove']>(), onEnd: vi.fn<Drag['onEnd']>() }
  const claim = vi.fn<(direction: DragDirection) => Drag | null>(() => drag)
  stops.push(trackTouchDrag(area, { axis, claim }))
  return { ...drag, claim }
}

let page: HTMLElement

beforeEach(() => {
  page = document.createElement('main')
  page.innerHTML = '<p>Expense</p><input><div class="modal-backdrop"><b>Dialog</b></div><div class="select-menu-popover"><i>Option</i></div>'
  document.body.append(page)
})

afterEach(() => {
  stops.splice(0).forEach(stop => stop())
  page.remove()
  vi.unstubAllGlobals()
})

describe('trackTouchDrag', () => {
  it('reports the distance from where the drag began and finishes past a third of the way', () => {
    const { claim, onEnd, onMove } = track(page)

    swipe(page, { x: 100, y: 300 }, { x: 220, y: 300 })

    expect(claim).toHaveBeenCalledExactlyOnceWith(1)
    // The first 12px decided that this is a sideways drag.
    expect(onMove).toHaveBeenLastCalledWith(108)
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('goes back when let go before a third of the way', () => {
    const { onEnd } = track(page)
    swipe(page, { x: 200, y: 300 }, { x: 290, y: 300 })
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('names the direction and never reports more than the travel or less than nothing', () => {
    const { claim, onMove } = track(page, 'x', 50)
    swipe(page, { x: 300, y: 300 }, { x: 100, y: 300 }, { release: false })
    expect(claim).toHaveBeenCalledExactlyOnceWith(-1)
    expect(onMove).toHaveBeenLastCalledWith(50)
    touch(page, 'touchmove', [{ x: 400, y: 300 }])
    expect(onMove).toHaveBeenLastCalledWith(0)
  })

  it('finishes a short, quick flick', () => {
    const { onEnd } = track(page)
    swipe(page, { x: 200, y: 300 }, { x: 260, y: 300 }, { duration: 80 })
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('does not take a finger slipping during a tap for a flick', () => {
    const { onEnd } = track(page)
    swipe(page, { x: 200, y: 300 }, { x: 225, y: 300 }, { duration: 30 })
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('goes back when flicked back, however far it was dragged', () => {
    const { onEnd } = track(page)
    swipe(page, { x: 50, y: 300 }, { x: 300, y: 300 }, { release: false })
    touch(page, 'touchmove', [{ x: 240, y: 300 }], { at: 2050 })
    touch(page, 'touchend', [], { at: 2050 })
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('judges by distance alone when the finger rests before letting go', () => {
    const { onEnd } = track(page)
    swipe(page, { x: 200, y: 300 }, { x: 260, y: 300 }, { duration: 80, release: false })
    touch(page, 'touchend', [], { at: 900 })
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false)
  })

  it.each([
    ['up and down', { x: 200, y: 500 }],
    ['mostly up and down', { x: 260, y: 400 }],
  ])('leaves scrolling %s to the browser', (_, to) => {
    const { claim } = track(page)
    swipe(page, { x: 200, y: 300 }, to)
    expect(claim).not.toHaveBeenCalled()
  })

  it('stops the browser from scrolling only once a drag is claimed', () => {
    const { claim } = track(page)
    touch(page, 'touchstart', [{ x: 200, y: 300 }])
    expect(touch(page, 'touchmove', [{ x: 205, y: 300 }]).defaultPrevented).toBe(false)
    expect(touch(page, 'touchmove', [{ x: 215, y: 300 }]).defaultPrevented).toBe(true)

    claim.mockReturnValue(null)
    touch(page, 'touchstart', [{ x: 200, y: 300 }])
    expect(touch(page, 'touchmove', [{ x: 215, y: 300 }]).defaultPrevented).toBe(false)
    expect(touch(page, 'touchmove', [{ x: 260, y: 300 }]).defaultPrevented).toBe(false)
    expect(claim).toHaveBeenCalledTimes(2)
  })

  it('leaves a scroll that is already under way alone', () => {
    const { claim } = track(page)
    touch(page, 'touchstart', [{ x: 200, y: 300 }])
    touch(page, 'touchmove', [{ x: 260, y: 300 }], { cancelable: false })
    expect(claim).not.toHaveBeenCalled()
  })

  it('offers a drag to the page only when nothing inside it wants the drag', () => {
    const outer = track(document)
    const inner = track(page)

    swipe(page.querySelector('p')!, { x: 100, y: 300 }, { x: 300, y: 300 })
    expect(inner.onEnd).toHaveBeenCalledExactlyOnceWith(true)
    expect(outer.claim).not.toHaveBeenCalled()

    inner.claim.mockReturnValue(null)
    swipe(page.querySelector('p')!, { x: 100, y: 300 }, { x: 300, y: 300 })
    expect(outer.onEnd).toHaveBeenCalledExactlyOnceWith(true)
  })

  it.each(['input', '.modal-backdrop b', '.select-menu-popover i'])('ignores sideways drags that start in %s', selector => {
    const { claim } = track(document)
    swipe(page.querySelector(selector)!, { x: 100, y: 300 }, { x: 300, y: 300 })
    expect(claim).not.toHaveBeenCalled()
  })

  it.each([5, window.innerWidth - 5])('leaves the screen edge at %ipx to the phone', x => {
    const { claim } = track(page)
    swipe(page, { x, y: 300 }, { x: 400, y: 300 })
    expect(claim).not.toHaveBeenCalled()
  })

  it('leaves a zoomed-in page free to pan', () => {
    const { claim } = track(page)
    vi.stubGlobal('visualViewport', { scale: 1.5 })
    swipe(page, { x: 100, y: 300 }, { x: 300, y: 300 })
    expect(claim).not.toHaveBeenCalled()
    vi.stubGlobal('visualViewport', { scale: 1 })
    swipe(page, { x: 100, y: 300 }, { x: 300, y: 300 })
    expect(claim).toHaveBeenCalledOnce()
  })

  it('goes back when a second finger lands or the phone takes the touch', () => {
    const { claim, onEnd } = track(page)
    swipe(page, { x: 100, y: 300 }, { x: 300, y: 300 }, { release: false })
    touch(page, 'touchstart', [{ x: 300, y: 300 }, { x: 350, y: 400 }])
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(false)
    touch(page, 'touchmove', [{ x: 100, y: 300 }, { x: 350, y: 400 }])
    expect(claim).toHaveBeenCalledOnce()

    swipe(page, { x: 100, y: 300 }, { x: 300, y: 300 }, { release: false })
    touch(page, 'touchcancel', [])
    expect(onEnd).toHaveBeenCalledTimes(2)
    expect(onEnd).toHaveBeenLastCalledWith(false)
  })

  it('leaves taps alone', () => {
    const { claim, onEnd } = track(page)
    touch(page, 'touchstart', [{ x: 200, y: 300 }])
    touch(page, 'touchend', [])
    expect(claim).not.toHaveBeenCalled()
    expect(onEnd).not.toHaveBeenCalled()
  })

  it('follows drags down inside a dialog, right up to the screen edge', () => {
    const { claim, onEnd } = track(page.querySelector<HTMLElement>('.modal-backdrop')!, 'y')
    swipe(page.querySelector('.modal-backdrop b')!, { x: 5, y: 300 }, { x: 5, y: 500 })
    expect(claim).toHaveBeenCalledExactlyOnceWith(1)
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('stops listening when told to', () => {
    const { claim } = track(page)
    stops.splice(0).forEach(stop => stop())
    swipe(page, { x: 100, y: 300 }, { x: 300, y: 300 })
    expect(claim).not.toHaveBeenCalled()
  })
})
