(() => {
  const storageKey = 'tally:theme:v1'
  let preference = 'system'
  try {
    const stored = localStorage.getItem(storageKey)
    if (stored === 'light' || stored === 'dark' || stored === 'system') preference = stored
  } catch {
    // Use the system preference when browser storage is unavailable.
  }
  const systemPrefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  const theme = preference === 'system' ? (systemPrefersDark ? 'dark' : 'light') : preference
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = theme
  const themeColor = document.querySelector('meta[name="theme-color"]')
  if (themeColor) themeColor.content = theme === 'dark' ? '#151513' : '#f7f4ee'
})();

// The page has the English first screen built in, for search engines and first-time visitors. Hide it before anything
// is drawn when the app is about to show something else. Keep the language rules in step with resolveLocale().
(() => {
  let openedBefore = false
  try {
    openedBefore = localStorage.getItem('tally:frontend:v2') !== null
  } catch {
    // Without storage every visit starts at the first screen.
  }
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
  const inChina = ['Asia/Shanghai', 'Asia/Urumqi', 'Asia/Chongqing', 'Asia/Harbin', 'Asia/Kashgar'].includes(timeZone)
  const language = navigator.languages.find(value => /^(en(-.*)?|zh|zh-cn|zh-hans.*)$/i.test(value)) ?? 'en'
  const opensInChinese = inChina || /^zh/i.test(language)
  if (openedBefore || opensInChinese || window.location.hash || window.self !== window.top) {
    document.documentElement.dataset.hideFirstScreen = ''
  }
})()
