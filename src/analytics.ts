import type { AppLocale } from './i18n/localization'
import type { CurrencyCode } from './domain/currency'

export const ANALYTICS_SESSION_KEY = 'tally:analytics-session:v1'

export const ANALYTICS_EVENTS = [
  'app_opened',
  'activity_created',
  'friend_added',
  'friend_removed',
  'category_selected',
  'category_summary_opened',
  'category_created',
  'category_updated',
  'category_deleted',
  'category_suggestion_kept',
  'category_suggestion_changed',
  'expense_added',
  'feedback_submitted',
  'summary_export_clicked',
  'csv_export_completed',
  'live_share_clicked',
  'live_activity_created',
  'live_activity_opened',
  'settlement_recorded',
  'currency_selected',
  'expense_input_manual_selected',
  'expense_input_ai_text_selected',
  'expense_input_ai_voice_selected',
  'expense_input_receipt_selected',
  'ai_receipt_requested',
  'ai_receipt_ready',
  'ai_receipt_failed',
  'ai_receipt_confirmed',
  'ai_text_requested',
  'ai_text_ready',
  'ai_text_clarification',
  'ai_text_failed',
  'ai_voice_requested',
  'ai_voice_ready',
  'ai_voice_clarification',
  'ai_voice_failed',
  'agent_guide_opened_sidebar',
  'agent_guide_opened_share',
  'agent_guide_opened_link',
  'agent_install_copied_claude_code',
  'agent_install_copied_codex',
  'agent_prompt_copied',
  'agent_link_requested',
  'agent_link_allowed',
  'agent_link_denied',
  'install_prompt_shown',
  'install_prompt_dismissed',
  'install_prompt_accepted',
  'foreign_expense_added',
  'foreign_settlement_recorded',
  'exchange_rate_changed',
  'view_currency_selected',
] as const

export type AnalyticsEvent = typeof ANALYTICS_EVENTS[number]
export type AnalyticsSurface = 'local' | 'live'

export type AnalyticsClient = {
  track: (
    event: AnalyticsEvent,
    surface: AnalyticsSurface,
    locale: AppLocale,
    currency?: CurrencyCode,
  ) => void
}

export function combineAnalyticsClients(...candidates: (AnalyticsClient | null)[]): AnalyticsClient | null {
  const clients = candidates.filter((client): client is AnalyticsClient => client !== null)
  if (!clients.length) return null
  return {
    track(...args) {
      for (const client of clients) {
        try {
          client.track(...args)
        } catch {
          // One provider must never prevent another provider or the user action.
        }
      }
    },
  }
}

type AnalyticsEnvironment = {
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

type AnalyticsDependencies = {
  enabled?: boolean
  fetcher?: typeof fetch
  storage?: Storage | null
  crypto?: Crypto
}

const SESSION_TOKEN_PATTERN = /^[a-f0-9]{32}$/

function randomSessionToken(cryptoProvider: Crypto) {
  const bytes = cryptoProvider.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

export function getOrCreateAnalyticsSessionToken(
  storage: Storage | null,
  cryptoProvider: Crypto,
) {
  try {
    const saved = storage?.getItem(ANALYTICS_SESSION_KEY)
    if (saved && SESSION_TOKEN_PATTERN.test(saved)) return saved
  } catch {
    // A blocked session store must never affect the app.
  }

  const token = randomSessionToken(cryptoProvider)
  try {
    storage?.setItem(ANALYTICS_SESSION_KEY, token)
  } catch {
    // The in-memory token is still usable for this page load.
  }
  return token
}

function validAnalyticsUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:'
      || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  } catch {
    return false
  }
}

export function createConfiguredAnalyticsClient(
  environment: AnalyticsEnvironment = import.meta.env as AnalyticsEnvironment,
  dependencies: AnalyticsDependencies = {},
): AnalyticsClient | null {
  const enabled = dependencies.enabled ?? import.meta.env.PROD
  if (!enabled) return null

  const supabaseUrl = environment.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '') ?? ''
  const publishableKey = environment.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? ''
  if (!supabaseUrl || !publishableKey || !validAnalyticsUrl(supabaseUrl)) return null

  try {
    const fetcher = dependencies.fetcher ?? window.fetch.bind(window)
    const storage = dependencies.storage === undefined ? window.sessionStorage : dependencies.storage
    const cryptoProvider = dependencies.crypto ?? window.crypto
    const sessionToken = getOrCreateAnalyticsSessionToken(storage, cryptoProvider)

    return {
      track(event, surface, locale, currency) {
        try {
          const request = fetcher(`${supabaseUrl}/rest/v1/rpc/record_analytics_event`, {
            method: 'POST',
            headers: {
              apikey: publishableKey,
              authorization: `Bearer ${publishableKey}`,
              'content-type': 'application/json',
            },
            cache: 'no-store',
            credentials: 'omit',
            keepalive: true,
            referrerPolicy: 'no-referrer',
            body: JSON.stringify({
              p_event_name: event,
              p_surface: surface,
              p_session_token: sessionToken,
              p_locale: locale,
              p_currency: currency ?? null,
            }),
          })
          void request.catch(() => undefined)
        } catch {
          // Analytics is best-effort and must never interrupt a user action.
        }
      },
    }
  } catch {
    return null
  }
}
