import { renderToStaticMarkup } from 'react-dom/server'
import { SEARCH_PAGES, type SearchPage } from './content'

const SITE = 'https://pengfanz.github.io/splitbill/'
const LANGUAGE = { en: 'en', 'zh-CN': 'zh-Hans' } as const
const TEXT = {
  en: { open: 'Open Tally', free: 'Free. No account, nothing to install.', more: 'More about Tally', home: 'Tally home' },
  'zh-CN': { open: '打开 Tally', free: '免费，无需注册，也不用下载。', more: '更多内容', home: 'Tally 首页' },
} as const

const FONTS = 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display&display=swap'
/** The pages run no scripts at all. */
const CONTENT_SECURITY_POLICY = "default-src 'none'; base-uri 'none'; form-action 'none'; img-src 'self'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com"

function Sections({ items }: { items: SearchPage['details'] }) {
  return items.map(({ title, text }) => <div key={title}><h3>{title}</h3><p>{text}</p></div>)
}

/** A complete page that reads the same whether or not any other file loads. */
export function renderSearchPage(page: SearchPage, css: string) {
  const text = TEXT[page.locale]
  const url = SITE + page.path
  const { example } = page
  const translated = page.locale === 'zh-CN'
  return `<!doctype html>${renderToStaticMarkup(
    <html lang={LANGUAGE[page.locale]}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light dark" />
        <meta httpEquiv="Content-Security-Policy" content={CONTENT_SECURITY_POLICY} />
        <meta name="referrer" content="no-referrer" />
        <title>{page.title}</title>
        <meta name="description" content={page.description} />
        <meta name="robots" content="index, follow, max-image-preview:large" />
        <link rel="canonical" href={url} />
        {translated && <link rel="alternate" hrefLang="en" href={SITE} />}
        {translated && <link rel="alternate" hrefLang="zh-Hans" href={url} />}
        {translated && <link rel="alternate" hrefLang="x-default" href={SITE} />}
        <link rel="icon" href="../favicon.svg" type="image/svg+xml" />
        <meta property="og:type" content="article" />
        <meta property="og:site_name" content="Tally" />
        <meta property="og:title" content={page.title} />
        <meta property="og:description" content={page.description} />
        <meta property="og:url" content={url} />
        <meta property="og:image" content={`${SITE}og.png`} />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="stylesheet" href={FONTS} />
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>
        <header><a className="brand" href="../" aria-label={text.home}>Tally<span>.</span></a><a className="open" href="../">{text.open}</a></header>
        <main>
          <h1>{page.heading}</h1>
          <p className="intro">{page.intro}</p>
          <p className="start"><a className="button" href="../">{text.open}</a><span>{text.free}</span></p>

          <section>
            <h2>{example.heading}</h2>
            <p>{example.intro}</p>
            <div className="example">
              <table>
                <thead><tr>{example.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
                <tbody>{example.rows.map(row => <tr key={row[0]}>{row.map((cell, index) => <td key={example.columns[index]}>{cell}</td>)}</tr>)}</tbody>
              </table>
              <div className="results">
                <h3>{example.resultHeading}</h3>
                <ul>{example.results.map(result => <li key={result}>{result}</li>)}</ul>
              </div>
            </div>
            <p className="note">{example.note}</p>
          </section>

          <section>
            <h2>{page.stepsHeading}</h2>
            <ol>{page.steps.map(step => <li key={step.title}><h3>{step.title}</h3><p>{step.text}</p></li>)}</ol>
          </section>

          <section className="list"><h2>{page.detailsHeading}</h2><Sections items={page.details} /></section>
          <section className="list"><h2>{page.questionsHeading}</h2><Sections items={page.questions} /></section>

          <p className="start"><a className="button" href="../">{text.open}</a><span>{text.free}</span></p>
        </main>
        <footer>
          <nav aria-label={text.more}>
            <a href="../">{text.home}</a>
            {SEARCH_PAGES.filter(other => other !== page).map(other => (
              <a key={other.path} href={`../${other.path}`} lang={LANGUAGE[other.locale]}>{other.heading}</a>
            ))}
          </nav>
        </footer>
      </body>
    </html>,
  )}\n`
}
