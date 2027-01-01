type NavigatorWithStandalone = Navigator & { standalone?: boolean }

export function isIosApp() {
  return globalThis.document?.documentElement.dataset.platform === 'ios'
}

export function isStandalonePwa() {
  return isIosApp()
    || window.matchMedia?.('(display-mode: standalone)').matches === true
    || (navigator as NavigatorWithStandalone).standalone === true
}
