# Tally (splitbill) — Agent Guide

Shared instructions for coding agents (Codex reads this file; Claude Code reads it through `CLAUDE.md`). Keep project knowledge here so both stay in sync.

Tally is a local-first, no-account shared-expense PWA: React 19 + TypeScript + Vite, TanStack Query, Zod, optional Supabase backend (Live sharing, analytics, feedback, AI quotas) and Supabase Edge Functions + OpenRouter for text/voice/receipt drafting. Production: https://pengfanz.github.io/splitbill/ (Vite base path `/splitbill/`).

Read before changing a boundary: [ARCHITECTURE.md](ARCHITECTURE.md), [TESTING.md](TESTING.md), [CONTRIBUTING.md](CONTRIBUTING.md), and the matching doc in `docs/` (ANALYTICS, LIVE_SHARING_EXPERIMENT, DEPLOYMENT, AI_EXPENSE_PREVIEW, FEEDBACK, EXPENSE_CATEGORIES, FRIEND_REMOVAL, RECEIPT_DIAGNOSTICS).

Read [docs/DESIGN.md](docs/DESIGN.md) before adding or changing a screen. It covers the patterns, shared components, colors and sizes to use, and the places that don't follow them yet.

## Checks (same as CI)

```bash
npm run typecheck
npm run lint            # zero warnings
npm run test:coverage   # 100% statements/branches/functions/lines — required
npm run build:pages
```

If `.claude/worktrees/` exists, Vitest also collects the test copies in it and they fail; add `--exclude '.claude/**'`.

Backend work: `npm run backend:start`, `npm run backend:reset`, `npm run test:backend` (pgTAP). Browser flows: `npm run test:e2e`. Playwright may fail with `listen EPERM 127.0.0.1:4173` inside a sandbox — rerun where the port can bind.

## Code rules

- Financial math lives in pure modules under `src/domain/` (no React imports). Persistence stays behind `src/data/` and `src/hooks/`. Direct imports, no barrels.
- Leftover cents of equal splits and receipt ties go to people ordered by `byExtraCentOrder(expenseId)` in `src/domain/expenses.ts`, not to whoever is listed first. A new expense gets a random ID, so tests for one must assert the amounts, not who paid the extra cent. Editing an equal expense without changing its amount or people keeps its stored shares (`equalSharesForSave`).
- Use `src/components/SelectMenu.tsx` for dropdowns. It opens above its trigger when there is no room below and always stays on screen; phone dialogs are bottom sheets, so triggers often sit near the bottom edge. jsdom has no layout, so check a menu's reach in a browser test at phone sizes (see `e2e-ai/ai-expense-preview.spec.ts`).
- Touch gestures go through `trackTouchDrag` in `src/components/touchDrag.ts`, which leaves taps, scrolling, text fields, dialogs, screen edges and zoomed-in pages alone. A claimed drag is marked with `preventDefault`, so the tabs (listening on the dashboard) win over the activity list (listening on `document`). Every gesture needs a button that does the same thing. Pass `dragToClose` to `ModalShell` only for dialogs that hold nothing typed. Test gestures with `src/test/touch.ts` and with real touch input in `e2e/touch-gestures.spec.ts`.
- Text fields are at least 16px up to 920px wide (one rule in `src/styles.css`). iPhones zoom in on smaller ones and stay zoomed, which turns swiping off. Check a new form with `expectPhoneSizedFields` in `e2e/textFields.ts`, which also catches values that no longer fit.
- `amount` and `shares` are always in the activity's main currency. What someone typed in another currency is in `expense.original`; read it only through `expenseOriginal` in `src/domain/exchange.ts`, which ignores one left behind by an older client's edit. Change an amount without setting a matching `original` (`withOriginal`, `convertTypedExpense`) and the typed amount disappears from the screen.
- Show amounts in a chosen currency through `src/domain/viewAmounts.ts` (`balancesInView`, `settlementsInView`, `expenseNetInView`, `totalInView`, `debtInView`), then `formatInView`. Never multiply a main-currency balance or share by a rate: it was rounded to cents already, so €110 comes back as €109.99.
- Exchange rates belong to the activity (`group.rates`, one per currency). Change them through `applyExchangeRates`, which recomputes every entry. An activity with one currency must stay free of rate requests and extra controls; `src/oneCurrencyBaseline.test.tsx` pins its screens, exports, and saved data.
- Read an expense's time through `expensePaidAt` (`paidAt ?? createdAt`) in `src/domain/expenses.ts`; `createdAt` is when it was entered and is never rewritten.
- Preserve the `tally:frontend:v2` localStorage schema (and `tally:identity:v1`) unless the change ships a tested migration.
- Every bug fix gets a regression test; new behavior gets user-focused tests.
- The frontend talks to Supabase via `fetch` to PostgREST RPCs in `src/features/liveSharing/liveActivityApi.ts` (`create_shared_activity`, `load_shared_activity`, `poll_shared_activity`, `update_shared_activity_v2`, `record_analytics_event`) — not `supabase-js` table queries. Browser roles never touch the `private` schema. Check SQL migrations before describing or changing the RPC contract.
- Live edit tokens live in the `#live=` URL fragment; the DB stores only a SHA-256 hash. Saves send an expected revision.
- New Supabase schema changes go in `supabase/migrations/` with pgTAP coverage in `supabase/tests/`.
- `src/features/mcp/` mixes Node-only modules (server, CLI, credential file, localhost hand-off) with browser-safe ones; the web app must import only `AgentLinkApproval.tsx`, `agentLinkProtocol.ts`, `linkableActivities.ts`, `AgentGuideModal.tsx`, `agentGuideState.ts` and `agentGuide.ts`. Build the agent server with `npm run mcp:build`; it ships on npm as `tally-splitbill-mcp` from `packages/tally-splitbill-mcp/`. Only publish the tarball CI packs with production settings (`npm run mcp:release` refuses other backends): a local `.env.local` may point at a preview project. After publishing, wait until `npm view tally-splitbill-mcp dist-tags.latest` shows the new version before smoke-testing; npm can serve a `0.0.0-stage` placeholder while it processes. See [docs/MCP.md](docs/MCP.md#releasing-the-npm-package).

## Privacy rules

- Analytics are allowlisted event names plus coarse metadata only (surface, locale, hashed session). Never send names, amounts, descriptions, balances, category names/IDs, activity IDs, URLs, or capability tokens. Mutation events fire only after successful persistence.
- Never print or commit publishable keys, edit tokens, session tokens, or capability URLs; use `<publishable-key>` / `[REDACTED]` in notes.
- Async analytics requests can arrive out of order — assert on the event-name set, not arrival order.

## Sharing gotcha

Native PNG sharing in `src/features/sharing/shareActivity.ts` passes `{ files: [file] }` only — adding `title`/`text`/`url` breaks WebKit/WeChat. If native share fails or is unsupported, download the PNG rather than substituting text.

## Google Search

- Google sees the app at `/splitbill/` as a first-time visitor: the fresh-start screen plus the name dialog. `src/components/AboutTally.tsx` holds the copy that says what Tally is. Keep it visible and accurate; without it the page was crawled but not indexed.
- Google often fails to fetch some or all of the app's files ("Other error" in Search Console), and then indexes the page without running the app. So the build puts the first screen into `index.html` (`src/firstScreen.tsx`, a plugin in `vite.config.ts`), and `public/theme-init.js` hides it before the first paint for returning visitors, links with a `#`, Chinese and embedded pages. A test compares it with the app's own first render: when it fails, update `renderFirstScreen` to match. To see what Google has, use URL inspection → View crawled page, and look for text inside `#root`.
- Pages for particular searches (trips, restaurant bills, roommates, and the Chinese introduction at `zh/`) live in `src/searchPages/content.ts`. The build writes them as plain HTML with no scripts or analytics; the dev server does not serve them. Update them when a feature they describe changes. Tests recompute their worked examples with the app's own split code. Add a page only when it has something of its own to say: near-copies count as spam. A new page also needs a line in `public/sitemap.xml` and a link in `AboutTally.tsx`.
- The service worker answers page loads only for the app's own address (`isAppNavigation`), so other pages under `/splitbill/` open for people who already use Tally.
- The English `app.title` and the `<title>` in `index.html` must match, because Google reads the title after the app has run.
- Crawlers read `robots.txt` only at the host root, which belongs to the separate `PengfanZ.github.io` site. The copy in `public/` has no effect on GitHub Pages, so submit the sitemap in Search Console.
- When you change that copy, update `lastmod` in `public/sitemap.xml`. After it deploys, resubmit the sitemap and request indexing in Search Console. Repeated requests for the same URL do not speed it up.

## Receipt AI gotchas

- Do not send receipt requests with strict `json_schema` output: Gemini Flash Lite models return a near-empty object or run to the token limit. Use JSON mode with the contract in the prompt plus local Zod validation.
- Keep OpenRouter `provider.sort.partition` at `'model'` when listing fallback models; `'none'` sorts every model by price and routes to the cheapest fallback first.
- Text and voice drafting (`parse-expense`) use the same models, JSON mode, `partition: 'model'`, and transient-failure retry as receipts; keep the two functions aligned. Voice retries once on the same model because Gemma 4 26B has no audio input and no other audio-capable ZDR model passed the eval. Change drafting models or prompt rules only after running `scripts/expense-eval` (see [docs/AI_EXPENSE_PREVIEW.md](docs/AI_EXPENSE_PREVIEW.md)).
- Change receipt models only after running `scripts/receipt-eval` (see [docs/AI_EXPENSE_PREVIEW.md](docs/AI_EXPENSE_PREVIEW.md#choosing-receipt-models)). Every `OPENROUTER_*MODEL` secret (`OPENROUTER_MODEL`, `OPENROUTER_FALLBACK_MODEL`, `OPENROUTER_VOICE_MODEL`, `OPENROUTER_VOICE_FALLBACK_MODEL`, `OPENROUTER_RECEIPT_MODEL`, `OPENROUTER_RECEIPT_FALLBACK_MODEL`) overrides the evaluated code default. Production should set none of them; as of 2026-09-24 it sets none. Verify with `npx supabase secrets list --project-ref <production-ref>`: a local `supabase link` may point at the preview project, so a bare command silently checks or changes the wrong project. The list shows SHA-256 digests; compare them against `printf %s '<model id>' | shasum -a 256` rather than printing values. After changing models, confirm in OpenRouter's logs that the production key is served the intended model.

## Workflow

- Work on a feature branch and open a PR to `main`; merging to `main` runs CI and deploys (migrations → Edge Functions → GitHub Pages). When a branch is done and checks pass, push it and open the PR without asking. Merging and deploying still wait for the maintainer.
- Cloudflare Pages builds every PR branch and comments its address on the PR: `https://<branch, with / as ->.tally-ai-preview.pages.dev`. It uses the preview backend, not production. Use it to try a change on a real phone before merging.
- Deploy only when the maintainer explicitly asks. After deploying, verify the production URL (fetch the HTML, then the referenced `assets/index-*.js`), not just the local build. Clean up any smoke-test data.
- Report security issues privately per [SECURITY.md](SECURITY.md); never describe unfixed vulnerabilities in public files, commits, or PRs.
