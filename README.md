# Tally

[![CI](https://github.com/PengfanZ/splitbill/actions/workflows/ci.yml/badge.svg)](https://github.com/PengfanZ/splitbill/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/demo-live-e8584f)](https://pengfanz.github.io/splitbill/)
[![Coverage](https://img.shields.io/badge/coverage-100%25-16724c)](TESTING.md)

A free, local-first shared-expense app for trips, dinners, homes, and other group activities—no account required. Tally tracks who paid, supports equal or exact splits, calculates clear suggested payments, and can synchronize a trusted group through a capability-protected live activity backed by Supabase. Manual entry stays first, with optional text, voice, and receipt-photo shortcuts that create reviewable drafts.

The [iPhone development preview](docs/IOS.md) runs the same interface in Capacitor with app-local data. The instructions below describe the web app.

On first use, Tally asks for a display name and stores that identity only in the current browser. The name replaces the ambiguous generic “You” in participant lists and is included as the sender identity when an activity link is shared.

Tally supports English and Simplified Chinese. It starts in Chinese when the browser language is Chinese or the device time zone is in mainland China; otherwise it starts in English. A manual choice in **Settings** is saved in the browser and always takes priority. Expense timestamps use the browser's IANA time zone, which is shown in Settings.

Production uses privacy-preserving first-party analytics through Supabase for both browser-local and live activity workflows. Only allowlisted event names, a coarse `local`/`live` surface, the resolved `en`/`zh-CN` UI locale, an allowlisted currency code for currency-selection events, and a one-way session hash are stored—never precise location, URLs, capability tokens, activity IDs, names, descriptions, amounts, audio, or balances. Separate event-name-only funnels measure text and voice AI request frequency and outcomes. Production can additionally enable Google Analytics 4 for traffic-source and feature-usage reports. GA4 uses cookies; its configured payloads exclude activity data and secret URLs, and advertising features are disabled. See [the analytics design](docs/ANALYTICS.md).

People can also leave an optional 1–5 rating or written feedback without leaving the app or creating an account. After a successful share, a small rating prompt may appear once per release; it never interrupts the share itself. Tally submits only the rating, message, selected category, app language, local/Live surface, and release label to a private, rate-limited Supabase table. Activity names, members, expenses, balances, and Live links are never attached. See [the feedback design](docs/FEEDBACK.md).

## Sharing and live collaboration

Tally supports two deliberately different sharing choices:

- **Start live activity** creates a short capability URL for one canonical activity in Supabase. Trusted recipients with the complete link can load and edit the same revision-checked data from different browsers. The Live invite can be copied, opened from a QR code, or sent through the device share sheet. Any holder of the complete link can explicitly end that capability; previously opened browsers keep their last recovery copy.
- **Export full summary** creates a PNG with every expense and payment, totals, and suggested payments. Active Live activities also include a QR invite.
- If Safari opens a Live link outside the installed PWA, **Join activity** safely transfers the copied link into the existing Tally app session.

Live links keep their secret edit token in the fragment; Supabase stores only its SHA-256 hash. Every browser that successfully opens a Live link keeps the latest full activity state as a recovery copy, while Supabase remains the source of truth for as long as that Live session is available. See [the live sharing architecture](docs/LIVE_SHARING_EXPERIMENT.md) and [production deployment guide](docs/DEPLOYMENT.md).

## Use Tally from Claude Code or Codex

The [`tally-splitbill-mcp`](packages/tally-splitbill-mcp/README.md) package is an MCP server that lets coding agents read and update Live activities. People ask in plain words, for example "add the shared rows from statement.csv to Tokyo trip".

```bash
claude mcp add tally -- npx -y tally-splitbill-mcp
codex mcp add tally -- npx -y tally-splitbill-mcp
```

- **What it works with:** Live activities only.
- **New activities:** an agent can create one, which opens in the browser.
- **Existing activities:** the person approves them once on Tally's **Let Claude Code use your activities?** screen. The agent gets activity names, never invite links.
- **Saving:** changes save right away like a friend's edits, and the agent recaps what it saved so people can review it in Tally.

In the app, the experimental **Use with AI agents** guide walks through setup, and agents can read [`llms.txt`](https://pengfanz.github.io/splitbill/llms.txt). It opens from the sidebar, from a Live activity's Share menu, or from [`#agents`](https://pengfanz.github.io/splitbill/#agents).

See [the MCP design](docs/MCP.md) and the [npm README](packages/tally-splitbill-mcp/README.md).

[Try the live demo](https://pengfanz.github.io/splitbill/)

For launch copy, a privacy-safe demo storyboard, and channel guidance, see the [promotion playbook](docs/PROMOTION.md).

![Friends sharing expenses with Tally](public/og.png)

## Highlights

- Create activity groups and add friends without requiring profiles or accounts.
- Choose a main currency for each activity, and add any expense or repayment in another one. Tally fills in the latest exchange rate, uses one rate per currency for the whole activity, and lets people change it.
- See balances in the currency you choose, without changing what your friends see.
- Record who paid and split expenses equally among everyone or only selected people, or enter exact amounts.
- Photograph a receipt, review the detected dishes and charges, assign each dish, and save a cent-exact split.
- Keep historical splits stable when friends join later, then explicitly edit an expense when it should include them.
- Remove friends from future expenses without changing old bills, balances, or settlements. Review affected records before confirming, and restore the same friend from **People → Removed friends**. Local and live activities follow the same participant rules.
- See clear person-to-person settlement directions instead of an ambiguous group balance.
- Record full or partial settlement payments, keep repayment history, and undo mistakes without inflating spending totals.
- Edit and delete expenses, or delete an entire activity and its local data.
- Export a shareable PNG summary for friends.
- Persist data in the browser and synchronize changes across open tabs.
- Install Tally as a PWA and reopen the local app shell without a network connection.
- Collaborate across browsers through short, revision-checked live activity links that automatically load newer changes while visible.
- End a Live link immediately without deleting the last synced recovery copies on participating devices.
- Continue a Safari-opened shared link in an installed Tally PWA without abandoning the existing app session.
- Measure anonymous local and live feature usage without sending activity data or secret URLs to analytics.
- Send a short idea or problem report inside Tally without opening GitHub or losing the current activity.
- Ask Claude Code or Codex to import statements, add expenses, record payments, and settle up in Live activities through the `tally-splitbill-mcp` server.
- Use the responsive interface on desktop or mobile.
- Switch between English and Simplified Chinese, with China-aware defaults and local-time expense timestamps.

## Important data note

Local activities remain in browser `localStorage` and can be viewed after the installed app shell has been cached for offline use. Live activities are stored in Supabase and are editable—and can be ended—by anyone with the full capability link while connected. Each participating browser also keeps the latest full Live snapshot locally: if the connection is unavailable, that recovery copy is read-only so offline changes cannot silently conflict. A person can explicitly duplicate it into an independent editable activity, or continue it locally after the backend confirms that the Live session has ended. There are no user accounts or participant-level permissions. Read [PRIVACY.md](PRIVACY.md) before deploying or sharing real activity data.

Balances are kept in the activity's main currency. An expense in another currency also keeps the amount that was typed, and is converted with the activity's rate for that currency. Rates are reference rates from [Frankfurter](https://frankfurter.dev) and can differ from what a bank or card charges; people can enter their own. An activity with one currency never asks for a rate.

## Tech stack

- React 19 and TypeScript
- Vite
- TanStack Query for live-activity server state, polling, and mutations
- Zod for versioned activity-snapshot validation
- Vite PWA and Workbox for installation and offline app-shell caching
- Lucide icons
- Vitest and Testing Library
- GitHub Actions for CI and deployment
- GitHub Pages for static hosting
- Supabase Postgres for optional live activities, private in-app feedback, AI quotas, and first-party product analytics
- Supabase Edge Functions and OpenRouter for optional text, voice, and receipt-photo expense drafting

## Getting started

Requirements:

- Node.js 24 recommended; Node.js 22.13 or newer is supported
- npm

```bash
git clone https://github.com/PengfanZ/splitbill.git
cd splitbill
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Local activities and PNG balance summaries work without a backend. To develop Live sharing as well, install a Docker-compatible runtime and the Supabase CLI dependencies included in this repository, then run:

```bash
cp .env.example .env.local
npm run backend:start
npm run backend:reset
npm run test:backend
npm run dev
```

After the local stack starts, replace `your-publishable-key` in `.env.local` with the publishable key printed by `npm run backend:start`. Production configuration and secrets are documented in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Available scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local development server |
| `npm run backend:start` | Start the local Supabase stack |
| `npm run backend:reset` | Recreate the local database and apply every migration |
| `npm run test:backend` | Run pgTAP database and security contracts |
| `npm run lint` | Lint all TypeScript and React files with zero warnings allowed |
| `npm test` | Run the Vitest unit, component, and behavior suite |
| `npm run test:all` | Run coverage plus the Playwright integration suite |
| `npm run test:behavior` | Run focused happy-path and edge-case scenarios |
| `npm run test:coverage` | Run all tests and enforce 100% coverage |
| `npm run test:e2e` | Run the stable and AI-preview Chromium integration suites |
| `npm run test:e2e:ai` | Run only the AI expense preview browser flow |
| `npm run typecheck` | Type-check every TypeScript and TSX file without emitting output |
| `npm run build:pages` | Build the static artifact with the GitHub Pages base path |
| `npm run build` | Build a root-hosted production artifact |
| `npm run preview` | Preview the production build locally |
| `npm run mcp:build` | Bundle the `tally-splitbill-mcp` server into `packages/tally-splitbill-mcp/dist/` |
| `npm run mcp:release` | Build the server for publishing; refuses any backend except production |
| `npm run mcp` | Run the locally built server |

## Project structure

```text
src/
├── App.tsx                    # Application orchestration
├── components/                # Reusable shell components
├── data/                      # Browser persistence
├── domain/                    # Models and pure financial logic
├── features/
│   ├── activity/              # Dashboard and expense workflows
│   ├── aiExpense/             # Preview-only conversational expense drafting
│   ├── feedback/              # Private in-app feedback flow and RPC client
│   ├── identity/              # Browser-local participant identity
│   ├── liveSharing/           # Capability links and backend synchronization
│   ├── mcp/                   # tally-splitbill-mcp server, CLI, and the browser approval screen
│   ├── receiptSplit/           # Receipt extraction, review, and deterministic allocation
│   └── sharing/               # Live-link handoff, QR invites, and PNG exports
├── hooks/                     # React lifecycle integrations
├── i18n/                      # Locale selection, translations, and time formatting
├── pwa/                       # Testable service-worker cache helpers
├── queryClient.ts             # Shared server-state defaults
└── sw.ts                      # Offline shell and cache lifecycle
packages/
└── tally-splitbill-mcp/       # npm package: package.json, README, and the built server
supabase/
├── migrations/                # Versioned schema and RPC releases
└── tests/                     # pgTAP database and security contracts
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for dependency boundaries and persistence rules.

## Quality and testing

Every push and pull request must pass:

- realistic happy-path tests;
- edge cases for cents, floating-point inputs, browser APIs, and persistence;
- direct unit tests for pure domain modules;
- compiler validation for every TypeScript and TSX file;
- ESLint with TypeScript and React Hooks rules and zero warnings;
- component and helper tests;
- Playwright integration tests against the production GitHub Pages build;
- pgTAP contracts for live-activity, analytics, and feedback access control, fail-closed function defaults, graph validation, revocation, privacy, retention, and per-client/project-wide budgets;
- 100% statement, branch, function, and line coverage;
- a production static build.

The complete contract is documented in [TESTING.md](TESTING.md).

## Deployment

Every pull request is type-checked, linted, tested, and built by GitHub Actions. A successful `main` release packs the `tally-splitbill-mcp` npm package with production settings, applies pending Supabase migrations, deploys the AI expense and receipt Edge Functions, and then publishes the configured frontend artifact to GitHub Pages. Publishing the package to npm is a manual step; see [releasing the npm package](docs/MCP.md#releasing-the-npm-package). Follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the one-time environment setup and release procedure.

The conversational expense flow keeps manual entry as the default and uses separate client/server kill switches. Its model strategy, privacy boundary, rate limits, synchronization behavior, test checklist, and isolated preview runbook for future AI changes live in [docs/AI_EXPENSE_PREVIEW.md](docs/AI_EXPENSE_PREVIEW.md).

## Contributing

Contributions and focused bug reports are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and use [SECURITY.md](SECURITY.md) for vulnerability reports.

## License

Tally is available under the [MIT License](LICENSE). Copyright (c) 2026 Pengfan Zhang.
