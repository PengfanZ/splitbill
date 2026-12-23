import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App'
import { insertFirstScreen, renderFirstScreen } from './firstScreen'

const page = '<body>\n    <div id="root"></div>\n  </body>'

/** The parts of the shell around any open dialog. */
function shellParts(root: ParentNode) {
  return ['.mobile-menu', '.sidebar', '.workspace'].map(selector => root.querySelector(`.app-shell > ${selector}`)?.outerHTML)
}

it('puts what Tally is into the page, readable without running the app', () => {
  const html = insertFirstScreen(page)
  const root = new DOMParser().parseFromString(html, 'text/html').getElementById('root')!
  expect(root.textContent).toContain('Split group expenses for free, with no account')
  expect(root.textContent).toContain('Tally is a free bill splitter')
})

it('matches what the app shows a first-time visitor, so nothing moves when it takes over', () => {
  const { container } = render(<App liveActivityClient={null} />)
  const fromPage = document.createElement('div')
  fromPage.innerHTML = renderFirstScreen()
  expect(shellParts(container)).not.toContain(undefined)
  expect(shellParts(fromPage)).toEqual(shellParts(container))
})

it('fails the build when the page has no empty root to fill', () => {
  expect(() => insertFirstScreen('<body></body>')).toThrow('index.html needs an empty #root')
})
