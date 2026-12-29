# Application architecture

Tally is local-first rather than frontend-only. Browser persistence powers private local activities, while an optional Supabase backend provides one canonical record for live activities. The codebase keeps those persistence modes and the financial domain separated clearly.

## Module boundaries

- `src/App.tsx` composes the application workflows and shell without owning persistence algorithms.
- `src/firstScreen.tsx` renders the first-time screen to HTML at build time, so search engines and slow connections get text before the app loads. Only `vite.config.ts` imports it; it is not part of the browser bundle.
- `src/domain/` contains data models and pure member, money, settlement, and split helpers.
- `src/data/` owns the versioned local-storage schema and defensive serialization.
- `src/hooks/` connects focused React lifecycle behavior, such as analytics reporting, to application services.
- `src/components/` contains reusable application-shell components with no expense rules.
- `src/features/activity/` contains the activity dashboard, form workflows, and immutable local-state transitions.
- `src/features/feedback/` owns the narrow feedback contract, Supabase RPC client, and self-contained submission dialog.
- `src/features/liveSharing/liveActivityQuery.ts` decides whether a live refresh needs a full record or only a lightweight revision check.
- `src/features/liveSharing/useLiveActivitySession.ts` owns capability-URL synchronization, backend loading and saving, optimistic-conflict recovery, and local live shortcuts.
- `src/features/sharing/` owns text summaries, PNG generation, and browser sharing fallbacks.
- `src/features/mcp/` holds the `tally-splitbill-mcp` MCP server for Claude Code and Codex. It runs in Node, is bundled separately by `vite.mcp.config.ts`, and works only with Live activities through the same RPCs as the browser. The web app imports only its browser-safe pieces: the `#agent-link=` approval screen and its hand-off protocol, and the experimental **Use with AI agents** guide with its install commands. See `docs/MCP.md`.
- `src/pwa/` contains pure service-worker cache-manifest helpers, while `src/sw.ts` owns install, activation, and fetch lifecycle events.
- `src/analytics.ts` owns the typed, non-blocking first-party event client.
- `src/security/` contains browser-side defense-in-depth guards for hosting limitations, including clickjacking protection.

Dependencies point inward: UI features may use domain and data utilities, while domain modules never import React or feature components. Imports are direct instead of routed through a barrel file.

## Persistence contract

The local-storage key remains `tally:frontend:v2`. Refactors must preserve this schema unless a deliberate migration is included and tested.

The current participant identity is stored separately under `tally:identity:v1`. Keeping it outside the activity schema avoids rewriting existing activity data when the user changes their display name.

Local activities continue to work when no Supabase environment variables are configured. A live activity is not duplicated into the local activity store: the browser saves only a shortcut and its capability, then loads the canonical state from Supabase.

Each activity stores one optional ISO currency code. Older local and shared activities without that field render as USD, while newly created activities persist an explicit selection. This is the activity's main currency: every stored `amount` and share is in it, so balances, settlements, and older clients never need to convert.

An expense or payment entered in another currency also stores `original`: the currency, amount, and shares that were typed. The activity stores `rates`, one rate per currency, as units of that currency per one main unit. `src/domain/exchange.ts` holds the conversions. Three rules keep the two in step:

- Changing a rate recomputes every entry in that currency from what was typed.
- `original.savedAt` must equal the entry's `updatedAt ?? createdAt`. An older client or agent that edits the amount leaves a stale `original` behind, and Tally then ignores it.
- The main currency can change only while no entry uses another currency.

Someone who chooses to see another currency gets it from `src/domain/viewAmounts.ts`, not by converting the main-currency balance. What was typed in that currency counts as it was typed, and only the rest is converted. Otherwise a cent goes missing on the way there and back: at 0.93468, half of €220 is stored as $117.68, which is €109.99. A payment that clears someone's balance clears it in every currency, and rounded balances always add up to the suggested payments.

`src/features/exchangeRates/` fetches the latest rates from Frankfurter when someone first picks another currency. The rates are saved with the entry, so everyone in the activity uses the same ones and nothing changes later without a person changing it. The currency a person sees balances in is theirs alone: it is stored on the device under `tally:view-currency:v1`, never in the activity.

## PWA and offline boundary

The production build generates an installable manifest, standard and maskable icons, and a versioned service worker under the configured Vite base path. The worker precaches only the static application shell and install assets. The large social preview image, cross-origin fonts, analytics requests, Supabase RPC responses, live activity data, and URL fragments are not stored in Cache Storage.

Same-origin precached assets are served by exact URL, with `Vary` ignored because every entry is a build-controlled immutable asset. Any same-origin request that is not already in the versioned precache goes to the network and is not added at runtime. Navigation to the app's own address is answered with the cached `index.html`; every other page under the base path, such as the search pages from `src/searchPages/`, goes to the network. The cached page allows browser-local activities from `localStorage` to render offline; live activities still require the network to load or synchronize. New service workers wait until existing app tabs close instead of forcing a reload that could interrupt an expense form.

Safari does not reliably route ordinary HTTPS links into an installed Home Screen web app. Tally handles that boundary explicitly: a Live activity opened in a browser can copy its full fragment-bearing URL, and the installed app's **Join activity** flow validates the Live capability before applying only its fragment to the current PWA session. The capability remains client-side and is not placed in a query string or sent through an intermediate handoff service.

## Sharing boundary

Tally does not encode complete activities into share URLs. A local activity can start a capability-protected Live session or export a PNG balance summary. Once Live, its short capability URL can be copied, shared through the device sheet, or rendered as a QR code. `src/features/sharing/sharedActivity.ts` defines the validated activity payload used by the Live backend and consistently remaps identities when a person explicitly duplicates a cached Live activity into an independent local copy.

## Live-sharing backend

Supabase stores the canonical live activity. A short activity code identifies the row, while a secret edit token in the URL fragment grants read/write access. The database stores only a SHA-256 hash of that token. Every update supplies an expected revision and increments it atomically, preventing silent last-write-wins data loss.

`src/features/liveSharing/` owns the typed API, URL, configuration, and versioned browser-shortcut contracts. `supabase/` contains RLS-protected private storage, secret-peppered request throttling, a byte-weighted project circuit breaker for validated Live creation, expiring activity rows, narrow security-definer RPC wrappers, and pgTAP security tests. Browser roles cannot query the private schema or execute private functions directly, and new database functions do not inherit browser execution by default.

The frontend treats Supabase as canonical whenever a live capability is active. Local shortcut rows contain only navigation metadata and credentials; they are never a second writable activity copy. Live capabilities are trusted-group bearer credentials rather than user authorization. See `docs/LIVE_SHARING_EXPERIMENT.md` and `docs/DEPLOYMENT.md` before changing this boundary.

## Analytics boundary

The configured production build sends a fixed event enum through `public.record_analytics_event`. Local activities remain entirely in browser storage; recording a local event never uploads the activity itself. The browser sends only the event name, coarse surface, resolved `en`/`zh-CN` UI locale, and a random session-scoped token. Locale represents the app language rather than physical location. The database stores a SHA-256 hash of that token in `private.analytics_events`, and browser roles have no table or aggregate-view access.

The RPC validates every value, applies the existing secret-peppered request throttle, consumes a project-wide event budget only after validation, and incrementally deletes events older than 90 days. Private daily, hourly, and locale aggregates support event counts and anonymous session funnels. A three-argument RPC overload classifies older clients as `unknown`, preserving compatibility without guessing their locale. There is no third-party analytics fallback. See `docs/ANALYTICS.md` before adding events or properties.

## Feedback boundary

The in-app form and one-tap post-share rating prompt call `public.submit_feedback` through one typed client and never read feedback back into the browser. The RPC requires a 1–5 rating, a trimmed 3–1,000-character message, or both, then validates category, locale, local/Live surface, and release label before writing to `private.feedback_submissions`. Browser roles have no table access. Burst and daily counters reuse the secret-peppered request-limit store, while the feedback row retains no network or analytics-session identifier. The prompt is activated only after successful share outcomes and is suppressed once per release using local-only storage.

Feedback is intentionally independent from activity state: `App.tsx` supplies only the coarse surface and release, and the modal has no access to groups, people, expenses, balances, or Live credentials. See `docs/FEEDBACK.md` before extending the payload.

## Change contract

Put financial calculations in pure domain helpers, browser APIs behind data or feature boundaries, and component-specific state beside the component that owns it. Every behavior change still follows the test requirements in `TESTING.md`.

Equal expenses store shares only for the selected participants. This keeps partial-group splits compatible with the existing expense schema and lets expense history display the participant count without a separate membership field.

An expense has two times. `createdAt` is when it was entered and is never rewritten. The optional `paidAt` is when it was paid, written only when a person or an agent picks a time. Everything that asks "when did this happen" (day grouping and order in the expense list, the CSV `paid_at` column, the agent server's `date`, filters and duplicate check) reads `expensePaidAt(expense)`, which is `paidAt ?? createdAt`. For Live activities the database validates `paidAt` and, when an update omits it for an expense that had one, keeps the earlier value, so an older client that rebuilds the expense on edit cannot drop it.

Settlement payments use the same transaction shape with `kind: "settlement"`: the payer is the person sending money and the single share belongs to the recipient. This lets the balance engine account for repayments without a parallel ledger. Spending summaries and exports exclude settlement amounts from total spending while preserving the payment in local history, recovery copies, and Live Supabase state.
