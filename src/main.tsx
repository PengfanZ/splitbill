import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { combineAnalyticsClients, createConfiguredAnalyticsClient } from './analytics'
import { createConfiguredGoogleAnalyticsClient } from './googleAnalytics'
import { deviceEntry } from './features/aiExpense/deviceEntry'
import { createConfiguredAiExpenseClient } from './features/aiExpense/aiExpenseApi'
import { createConfiguredFeedbackClient } from './features/feedback/feedbackApi'
import { createConfiguredReceiptClient } from './features/receiptSplit/receiptApi'
import { captureInstallPrompt } from './pwa/installGuide'
import { reloadOnServiceWorkerUpdate } from './pwa/serviceWorkerUpdates'
import { isEmbeddedWindow, renderFrameProtection } from './security/frameProtection'
import './styles.css'

const rootElement = document.getElementById('root')

if (!rootElement) throw new Error('Tally requires a root element')

if (isEmbeddedWindow()) {
  renderFrameProtection(rootElement)
} else {
  captureInstallPrompt(window)
  const analyticsClient = combineAnalyticsClients(
    createConfiguredAnalyticsClient(),
    createConfiguredGoogleAnalyticsClient(),
  )
  const aiExpenseClient = deviceEntry ? deviceEntry.ai : createConfiguredAiExpenseClient()
  const feedbackClient = createConfiguredFeedbackClient()
  const receiptClient = deviceEntry ? deviceEntry.receipt : createConfiguredReceiptClient()
  createRoot(rootElement).render(
    <StrictMode>
      <App aiExpenseClient={aiExpenseClient} analyticsClient={analyticsClient} feedbackClient={feedbackClient} receiptClient={receiptClient} />
    </StrictMode>,
  )

  if (navigator.serviceWorker) {
    reloadOnServiceWorkerUpdate(navigator.serviceWorker, window.location.reload.bind(window.location))
  }
}
