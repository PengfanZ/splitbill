import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { FreshStart, Sidebar, Topbar } from './components/AppShell'

const EMPTY_ROOT = '<div id="root"></div>'

type Handlers<Props> = Pick<Props, { [Key in keyof Props]-?: Key extends `on${string}` | `set${string}` ? Key : never }[keyof Props]>
/** Plain HTML carries no event handlers, so there is nothing to pass. */
const noHandlers = {} as Handlers<ComponentProps<typeof Sidebar>> & Handlers<ComponentProps<typeof Topbar>> & Handlers<ComponentProps<typeof FreshStart>>

/**
 * The screen a first-time visitor sees, as HTML. The build puts it in the page because Google often gives up on
 * fetching the app's files, and then indexes a page without any text. React replaces it when the app mounts.
 */
export function renderFirstScreen() {
  return renderToStaticMarkup(
    <div className="built-in-first-screen">
      <div className="app-shell">
        <Sidebar {...noHandlers} groups={[]} selectedId={null} hasUnreadChangelog />
        <div className="workspace">
          <Topbar {...noHandlers} query="" />
          <FreshStart {...noHandlers} />
        </div>
      </div>
    </div>,
  )
}

export function insertFirstScreen(html: string) {
  if (!html.includes(EMPTY_ROOT)) throw new Error('index.html needs an empty #root for the first screen')
  return html.replace(EMPTY_ROOT, () => `<div id="root">${renderFirstScreen()}</div>`)
}
