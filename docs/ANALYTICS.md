# Product analytics

Tally keeps first-party product events in Supabase and optionally mirrors those allowlisted events to Google Analytics 4. Neither adapter deliberately sends activity data or live-link capabilities. GA4 is cookie-based, unlike the session-scoped first-party store.

## Event contract

The Supabase contract below is unchanged by GA4. Its event list is shared with the Google adapter in `src/analytics.ts`.

The browser may send only these event names:

- `app_opened`
- `activity_created`
- `friend_added`
- `friend_removed`
- `category_selected`
- `category_summary_opened`
- `category_created`
- `category_updated`
- `category_deleted`
- `category_suggestion_kept`
- `category_suggestion_changed`

- `expense_added`
- `feedback_submitted`
- `summary_export_clicked`
- `csv_export_completed`
- `live_share_clicked`
- `live_activity_created`
- `live_activity_opened`
- `settlement_recorded`
- `currency_selected`
- `expense_input_manual_selected`
- `expense_input_ai_text_selected`
- `expense_input_ai_voice_selected`
- `expense_input_receipt_selected`
- `ai_receipt_requested`
- `ai_receipt_ready`
- `ai_receipt_failed`
- `ai_receipt_confirmed`
- `ai_text_requested`
- `ai_text_ready`
- `ai_text_clarification`
- `ai_text_failed`
- `ai_voice_requested`
- `ai_voice_ready`
- `ai_voice_clarification`
- `ai_voice_failed`
- `agent_guide_opened_sidebar`
- `agent_guide_opened_share`
- `agent_guide_opened_link`
- `agent_install_copied_claude_code`
- `agent_install_copied_codex`
- `agent_prompt_copied`
- `agent_link_requested`
- `agent_link_allowed`
- `agent_link_denied`
- `install_prompt_shown`
- `install_prompt_dismissed`
- `install_prompt_accepted`
- `foreign_expense_added`
- `foreign_settlement_recorded`
- `exchange_rate_changed`
- `view_currency_selected`

Category tracking records only the event name, local/live surface, locale, and existing
pseudonymous session identifier—never category names/IDs, expense data, or activity links.
`category_selected` means the user chose a different category in the expense form
(including General); it measures exploration, not a saved expense. `category_summary_opened`
fires when entering By category, not on rerenders or clicking the already-open tab.
Created/updated/deleted events fire only after a successful category save, not on
cancellation, rejected Live saves, or another browser receiving a change. Existing
event-grouped reports include these names automatically; app-open counts are unchanged.

The expense form suggests a built-in category from keywords in a new expense's
description. Applying or updating that suggestion is not a person's choice, so it never
sends `category_selected`. After a new expense saves successfully (local state update or
accepted Live revision), `category_suggestion_kept` records that it was saved with the
suggested category, and `category_suggestion_changed` records that someone replaced a
suggestion with another category (including General). Expenses saved without a suggestion,
edits, AI batches, receipts, and failed saves send neither. Like every category event, these
carry no category, keyword, description, or amount.

Each current event also has exactly one surface (`local` or `live`) and one resolved app locale (`en` or `zh-CN`). Historical rows from versions that supported URL snapshots may still contain the legacy `snapshot` surface. `currency_selected` additionally includes one constrained ISO currency code from Tally’s supported list; every other event must omit it. The locale is the language Tally is currently displaying, including a saved manual choice; it is not a country, GPS coordinate, IP-derived location, or full browser-language fingerprint. The request contains a random 128-bit session token stored in browser session storage. The database stores only its SHA-256 hash, which supports within-session funnels without creating a persistent visitor profile.

Historical events and requests from older installed PWAs are stored as `unknown`. This avoids misclassifying legacy traffic as English while the new frontend version rolls out.

Do not add arbitrary metadata to this contract. Analytics must never receive URLs or fragments, activity codes, edit tokens, participant names or IDs, activity names, expense descriptions, amounts, balances, or snapshots.

## Request and storage boundary

`src/analytics.ts` sends events as non-blocking `fetch` requests with `keepalive`, omitted credentials, and no referrer. Failed analytics requests are ignored and never affect local or live workflows.

`public.record_analytics_event` is the only browser-callable database entry point. It validates the event, surface, locale, and session-token shape; applies hashed-IP throttling; consumes one unit from a server-only 5,000-event rolling daily project budget; hashes the session token; and inserts into `private.analytics_events`. Invalid events still consume their client throttle but do not consume project capacity. Browser roles cannot read or write the event or budget tables directly and cannot read `private.analytics_daily`, `private.analytics_hourly`, or `private.analytics_locale_daily`.

Opening the app records its initial surface. Successful product actions are measured only after their local state update or live revision save succeeds. A failed expense or settlement save does not produce a success event. Currency selection is intentionally an interaction event: it records a deliberate change in either currency selector, even if the person later cancels activity creation or a live update cannot be saved.

`friend_added` records one event after a successful friend-add action, including activity creation when at least one initial friend is supplied. Adding several friends in one submission still records one event. Failed Live saves do not count, and the request never includes friend names, IDs, or a friend count.

`friend_removed` records one event after a confirmed removal succeeds, with `local` or `live` surface and interface locale. Opening or canceling the dialog, failed/conflicted Live saves, restoration, and another browser receiving the change do not count. No friend names, IDs, activity codes, balances, or bill details are sent. This is a count of successful removal actions, not unique friends or permanent record deletions. Generic event-grouped hourly/daily reports include it automatically; app-open-only reports remain unchanged.

`expense_added` records one event after a successful add action. Saving an AI-generated batch still records one event, matching the single confirmation and atomic state update rather than sending one analytics request per expense. The request never includes the batch size or any expense data.

`feedback_submitted` records one event only after `submit_feedback` accepts a rating, a written note, or both. It does not include the rating, category, message, release, or any activity data; those fields remain in the separate private feedback store described in [FEEDBACK.md](FEEDBACK.md). Cancelled and rejected submissions do not count.

`live_share_clicked` is also an intentional interaction event. It records when someone chooses **Start live activity**, before the backend request begins. Compare it with `live_activity_created` to distinguish sharing intent from successful Live activity creation. It contains no activity or link data.

`summary_export_clicked` records when someone chooses **Export full summary**, before PNG generation or any share, download, or clipboard fallback begins. It measures export intent rather than successful delivery and contains no activity name, participants, expenses, balances, Live URL, QR code, or generated image data.

Expense-input tab events measure exploration before any AI request. They are recorded only when someone deliberately switches to manual, AI text, AI voice, or receipt entry; rendering the default manual tab and clicking an already-selected tab do not count. The corresponding selection events therefore show anonymous sessions that explored each optional entry mode even if they never submitted content. `expense_input_manual_selected` shows sessions that returned to manual entry after exploring another mode.

AI entry then uses separate service funnels for `text`, `voice`, and receipt parsing. `requested` is recorded immediately before each real Edge Function request, including model follow-ups. Text and voice record `ready`, `clarification`, or `failed`; receipts record `ready`, `confirmed`, or `failed`. Deterministic local clarification, microphone permission errors, unsupported browsers, and empty recordings do not count as AI requests because they never reach the service. These events contain only the event name, surface, locale, and anonymous session hash. Prompts, clarification answers, audio, receipt images, model output, draft counts, latency, member data, and expense data are never sent to analytics.

### Agent guide and agent link events

These measure the experimental **Use with AI agents** guide and the approval screen that `tally-splitbill-mcp` opens. Like `live_share_clicked`, they are interaction events. They carry only the event name, surface, locale and session hash: no command or prompt text, activity name, Live code, link, port or state value. The `tally-splitbill-mcp` program itself sends no analytics.

- **Guide opened**, split by entry point:
  - `agent_guide_opened_sidebar`: the sidebar entry.
  - `agent_guide_opened_share`: a Live activity's Share menu, so always the `live` surface.
  - `agent_guide_opened_link`: each arrival through the `#agents` link, counted when the link is followed, even if a first-time visitor picks a name before the guide shows.
- **Install command copied**, split by agent: `agent_install_copied_claude_code` and `agent_install_copied_codex`. Only successful copies count.
- **Prompt copied:** `agent_prompt_copied`, after an example prompt in a Live activity's guide is copied successfully.
- **Approval screen:**
  - `agent_link_requested`: once per request, when the screen appears.
  - `agent_link_allowed`: on **Allow**, sent as the browser hands off to the local program.
  - `agent_link_denied`: on **Don’t allow** or closing the screen.

A funnel of `agent_guide_opened_*` → `agent_install_copied_*` → `agent_link_requested` → `agent_link_allowed` shows how many sessions get from reading the guide to connecting an agent. Agents that create their own activities never show the approval screen, so `agent_link_*` undercounts connected agents. npm download counts for `tally-splitbill-mcp` give a separate view of installs.

### Install prompt events

After someone creates their first activity in a browser tab, Tally shows a one-time card that explains how to install it in that browser (see `src/pwa/installGuide.ts`). Safari can clear a site's storage after seven days of use without visiting it; installed Home Screen and Dock apps are exempt. The events carry only the event name, surface, locale and session hash: no browser, platform or activity data.

- `install_prompt_shown`: once per page load while the card is visible.
- `install_prompt_dismissed`: **Not now**, **Got it**, or closing Chromium's install dialog without installing.
- `install_prompt_accepted`: Chromium reports the install dialog was accepted. Safari offers no such signal, so Home Screen and Dock installs are not counted.

### Exchange rate events

These measure whether people use more than one currency in an activity. They carry only the event name, surface, locale and session hash: no currency, rate, amount or expense data. The database rejects them if they name a currency.

- `foreign_expense_added`: a new expense was saved in a currency other than the activity's main one. It is sent in addition to `expense_added`, so the two together give the share of saves that use another currency. An AI batch counts once if any expense in it does. Edits do not count.
- `foreign_settlement_recorded`: the same for a payment, in addition to `settlement_recorded`.
- `exchange_rate_changed`: new rates were saved in **Activity options**. A rate that is set or changed while entering or editing an expense or payment does not count.
- `view_currency_selected`: someone switched the currency they see an activity in, including back to the main one. Picking the currency already shown does not count. This is an interaction event: the choice stays on the device and changes nothing in the activity.

The first three are sent only after the local state update or an accepted Live revision. `currency_selected` is separate: it records the choice of an activity's main currency.

## Google Analytics 4 (optional)

Set the public build variable `VITE_GA_MEASUREMENT_ID` to the web stream's `G-…` ID. No extra package, database schema, or per-action integration is needed. `combineAnalyticsClients` keeps failures isolated between providers. The tag loads asynchronously once at application startup, outside React rendering. Blocked requests are not retried, and its pre-load command queue is bounded.

There is currently no in-app consent prompt. A configured production build loads GA4 automatically and uses Analytics cookies to recognize returning browsers. Operators must assess notice and consent obligations for their audience before enabling it; disabled advertising is not a substitute for any required consent. Google receives normal network/device information, so this is not anonymous or cookieless tracking. To disable it, clear the build variable and redeploy (already-open/older cached clients may keep their existing configuration until updated).

Keep **Enhanced measurement OFF** in the web stream, including history-change page views, form interactions, and downloads. Keep Google Signals, advertising integrations, and user-provided data collection off. The app sets `send_page_view: false` and emits one explicit `page_view` on `app_opened`; it does not count each Live poll, modal, or activity selection as a new page view. The existing `app_opened` and other product events are also mirrored, so do not add page views and app opens together to calculate visits. GA4 may still collect its standard session/engagement events.

Each explicit Google event contains only the event name, coarse `surface`, `app_locale`, and an optional `selected_currency` for `currency_selected`, plus a fixed app title, the app's base URL, and the referring origin. The app strips query strings, fragments, and referrer paths, and clears campaign parameters; full UTM campaign reporting is deliberately not enabled. No Supabase session token, activity ID, participant identity, receipt, audio, prompt, balance, amount, or expense description is forwarded.

The Google tag is third-party JavaScript executing in the same page, **not sandboxed** from app state. Sanitizing the configured payload is not a guarantee against a compromised or reconfigured tag. Do not add Tag Manager containers, advertising scripts, automatic form collection, or arbitrary event metadata without reviewing this trust boundary. CSP adds only the required measurement sources, not advertising domains, `unsafe-inline` scripts, or `unsafe-eval`.

To inspect usage in GA4:

- **Reports → Realtime**: confirm current traffic after release.
- **Reports → Acquisition → Traffic acquisition**: compare available referral sources (apps that suppress referrers may appear as direct traffic).
- **Reports → Engagement → Events**: inspect existing product event names such as `csv_export_completed`, `ai_text_requested`, and `friend_removed`.
- Add event-scoped custom dimensions for `surface`, `app_locale`, and `selected_currency` in **Admin → Custom definitions** if you want to break reports down by these fields. Standard reports are not immediate; use Realtime for initial verification.

Keep the property's reporting timezone at **America/New_York** to match the Supabase reports. GA4 cookie-based user/session counts and Supabase tab-scoped session hashes have different definitions and should not be expected to match.

References: [manual page views](https://developers.google.com/analytics/devguides/collection/ga4/views), [configuration fields](https://developers.google.com/analytics/devguides/collection/ga4/reference/config), [CSP sources](https://developers.google.com/tag-platform/security/guides/csp).

## Reports in Supabase

Create saved report queries in **Supabase Dashboard → SQL Editor**, then add them to the custom **Observability → Home** report. The daily aggregate is the default operational view:

```sql
select event_day, event_name, surface, events, sessions
from private.analytics_daily
order by event_day desc, event_name, surface;
```

The Home report's **SplitBill - App Usage Summary** block uses a table instead of a chart so the current usage and trend are immediately readable. `Today` follows the Eastern calendar day. The weekly and monthly rows compare rolling 7- and 30-day windows with the immediately preceding windows of the same length:

```sql
with boundaries as (
  select
    now() as current_end,
    now() - interval '7 days' as week_start,
    now() - interval '14 days' as previous_week_start,
    now() - interval '30 days' as month_start,
    now() - interval '60 days' as previous_month_start,
    (
      date_trunc('day', now() at time zone 'America/New_York')
      at time zone 'America/New_York'
    ) as today_start
),
usage as (
  select
    count(distinct session_hash) filter (
      where occurred_at >= today_start and occurred_at < current_end
    )::bigint as sessions_today,
    count(*) filter (
      where occurred_at >= today_start and occurred_at < current_end
    )::bigint as opens_today,
    count(distinct session_hash) filter (
      where occurred_at >= week_start and occurred_at < current_end
    )::bigint as sessions_week,
    count(distinct session_hash) filter (
      where occurred_at >= previous_week_start and occurred_at < week_start
    )::bigint as sessions_previous_week,
    count(*) filter (
      where occurred_at >= week_start and occurred_at < current_end
    )::bigint as opens_week,
    count(*) filter (
      where occurred_at >= previous_week_start and occurred_at < week_start
    )::bigint as opens_previous_week,
    count(distinct session_hash) filter (
      where occurred_at >= month_start and occurred_at < current_end
    )::bigint as sessions_month,
    count(distinct session_hash) filter (
      where occurred_at >= previous_month_start and occurred_at < month_start
    )::bigint as sessions_previous_month,
    count(*) filter (
      where occurred_at >= month_start and occurred_at < current_end
    )::bigint as opens_month,
    count(*) filter (
      where occurred_at >= previous_month_start and occurred_at < month_start
    )::bigint as opens_previous_month
  from private.analytics_events, boundaries
  where event_name = 'app_opened'
    and occurred_at >= previous_month_start
    and occurred_at < current_end
)
select
  period as "Period",
  sessions_display as "Sessions vs prior",
  opens_display as "App opens vs prior"
from usage
cross join lateral (
  values
    (1, 'Today', sessions_today::text, opens_today::text),
    (
      2,
      'Last 7 days',
      concat(
        sessions_week,
        case
          when sessions_previous_week = 0 then ' · new'
          when sessions_week > sessions_previous_week then ' ↑' || round(100.0 * (sessions_week - sessions_previous_week) / sessions_previous_week)::int || '%'
          when sessions_week < sessions_previous_week then ' ↓' || abs(round(100.0 * (sessions_week - sessions_previous_week) / sessions_previous_week)::int) || '%'
          else ' →0%'
        end
      ),
      concat(
        opens_week,
        case
          when opens_previous_week = 0 then ' · new'
          when opens_week > opens_previous_week then ' ↑' || round(100.0 * (opens_week - opens_previous_week) / opens_previous_week)::int || '%'
          when opens_week < opens_previous_week then ' ↓' || abs(round(100.0 * (opens_week - opens_previous_week) / opens_previous_week)::int) || '%'
          else ' →0%'
        end
      )
    ),
    (
      3,
      'Last 30 days',
      case
        when sessions_previous_month = 0 then sessions_month || ' · no prior data'
        when sessions_month > sessions_previous_month then sessions_month || ' ↑' || round(100.0 * (sessions_month - sessions_previous_month) / sessions_previous_month)::int || '%'
        when sessions_month < sessions_previous_month then sessions_month || ' ↓' || abs(round(100.0 * (sessions_month - sessions_previous_month) / sessions_previous_month)::int) || '%'
        else sessions_month || ' →0%'
      end,
      case
        when opens_previous_month = 0 then opens_month || ' · no prior data'
        when opens_month > opens_previous_month then opens_month || ' ↑' || round(100.0 * (opens_month - opens_previous_month) / opens_previous_month)::int || '%'
        when opens_month < opens_previous_month then opens_month || ' ↓' || abs(round(100.0 * (opens_month - opens_previous_month) / opens_previous_month)::int) || '%'
        else opens_month || ' →0%'
      end
    )
) as summary(sort_order, period, sessions_display, opens_display)
order by sort_order;
```

Use the report block's **As table** setting. An upward arrow means growth against the preceding equivalent window, a downward arrow means decline, and `no prior data` means tracking has not yet collected a complete comparison window. Do not label these values as users: `session_hash` identifies an anonymous browser session, and one person can create more than one session.

Add a second **As table** block named **SplitBill - AI Entry Usage** to monitor text and voice frequency and reliability without activity data:

```sql
with usage as (
  select
    event_name,
    count(*) filter (
      where occurred_at >= (
        date_trunc('day', now() at time zone 'America/New_York')
        at time zone 'America/New_York'
      )
    )::bigint as today_events,
    count(distinct session_hash) filter (
      where occurred_at >= (
        date_trunc('day', now() at time zone 'America/New_York')
        at time zone 'America/New_York'
      )
    )::bigint as today_sessions,
    count(*) filter (where occurred_at >= now() - interval '7 days')::bigint as last_7_days_events,
    count(distinct session_hash) filter (where occurred_at >= now() - interval '7 days')::bigint as last_7_days_sessions,
    count(*) filter (where occurred_at >= now() - interval '30 days')::bigint as last_30_days_events,
    count(distinct session_hash) filter (where occurred_at >= now() - interval '30 days')::bigint as last_30_days_sessions
  from private.analytics_events
  where event_name like 'ai\_%' escape '\'
    or event_name like 'expense\_input\_%\_selected' escape '\'
  group by event_name
), rows(event_name, sort_order, label, metric) as (
  values
    ('expense_input_ai_text_selected', 1, 'Text tab explorers (sessions)', 'sessions'),
    ('expense_input_ai_voice_selected', 2, 'Voice tab explorers (sessions)', 'sessions'),
    ('expense_input_manual_selected', 3, 'Returned to manual (sessions)', 'sessions'),
    ('ai_text_requested', 4, 'Text requests', 'events'),
    ('ai_voice_requested', 5, 'Voice requests', 'events'),
    ('ai_text_ready', 6, 'Text drafts ready', 'events'),
    ('ai_voice_ready', 7, 'Voice drafts ready', 'events'),
    ('ai_text_clarification', 8, 'Text clarifications', 'events'),
    ('ai_voice_clarification', 9, 'Voice clarifications', 'events'),
    ('ai_text_failed', 10, 'Text failures', 'events'),
    ('ai_voice_failed', 11, 'Voice failures', 'events')
)
select
  rows.label as "AI outcome",
  case rows.metric when 'sessions' then coalesce(usage.today_sessions, 0) else coalesce(usage.today_events, 0) end as "Today",
  case rows.metric when 'sessions' then coalesce(usage.last_7_days_sessions, 0) else coalesce(usage.last_7_days_events, 0) end as "Last 7 days",
  case rows.metric when 'sessions' then coalesce(usage.last_30_days_sessions, 0) else coalesce(usage.last_30_days_events, 0) end as "Last 30 days"
from rows
left join usage using (event_name)
order by rows.sort_order;
```

The first two rows answer how many anonymous browser sessions explored AI text or voice, including people who stopped before submitting anything. `Text requests` and `Voice requests` are provider-facing frequency metrics. Compare explorers with requests to see discovery-to-attempt conversion, then compare requests with ready, clarification, and failure rows to spot reliability changes. One conversational entry may make several requests when the model asks follow-up questions.

For a chronological hourly usage chart, query the UTC hourly aggregate and convert the label to the reporting timezone. This example uses Eastern Time; replace `America/New_York` with `Asia/Shanghai` for China time:

```sql
select
  event_hour at time zone 'America/New_York' as event_hour_local,
  sum(events)::bigint as events
from private.analytics_hourly
where event_hour >= now() - interval '7 days'
group by event_hour
order by event_hour;
```

In the SQL Editor chart, use `event_hour_local` for the X-axis and `events` for the Y-axis. The view retains `event_name` and `surface`, so add either column to the query when you want separate series. Do not sum the view's `sessions` column across event names or surfaces because the same anonymous session may appear in more than one group.

For a 30-day locale breakdown, use app-open events because each anonymous browser session records one initial app open:

```sql
select
  locale,
  sum(events)::bigint as app_opens,
  sum(sessions)::bigint as sessions
from private.analytics_locale_daily
where event_day >= current_date - 29
  and event_name = 'app_opened'
group by locale
order by sessions desc, locale;
```

In the SQL Editor chart, use `locale` for the X-axis and `sessions` for the Y-axis. `unknown` represents historical events and older installed clients, not an additional detected language.

For a 30-day currency-selection chart:

```sql
select
  currency,
  count(*)::bigint as selections,
  count(distinct session_hash)::bigint as sessions
from private.analytics_events
where occurred_at >= current_date - 29
  and event_name = 'currency_selected'
group by currency
order by selections desc, currency;
```

In the SQL Editor chart, use `currency` for the X-axis and `selections` for the Y-axis. This measures deliberate selector changes, not the currencies of every activity: someone who keeps the preselected default does not generate a selection event.

For the 30-day share of new expenses and payments that use another currency:

```sql
select
  count(*) filter (where event_name = 'expense_added') as expense_saves,
  count(*) filter (where event_name = 'foreign_expense_added') as foreign_expense_saves,
  count(*) filter (where event_name = 'settlement_recorded') as payments,
  count(*) filter (where event_name = 'foreign_settlement_recorded') as foreign_payments
from private.analytics_events
where occurred_at >= current_date - 29;
```

These events exist only from the release that added them, so compare periods after it.

To compare the usual hour of day rather than a chronological timeline:

```sql
select
  extract(hour from event_hour at time zone 'America/New_York')::integer as hour_of_day,
  sum(events)::bigint as events
from private.analytics_hourly
where event_hour >= now() - interval '30 days'
group by hour_of_day
order by hour_of_day;
```

For a seven-day local-versus-live summary:

```sql
select
  surface,
  event_name,
  count(*) as events,
  count(distinct session_hash) as sessions
from private.analytics_events
where occurred_at >= now() - interval '7 days'
group by surface, event_name
order by surface, event_name;
```

To see when people choose Live sharing, including attempts that do not finish creating a Live activity:

```sql
select
  occurred_at at time zone 'America/New_York' as clicked_at_local
from private.analytics_events
where event_name = 'live_share_clicked'
order by occurred_at desc
limit 100;
```

For an hour-of-day chart, aggregate the same event through the hourly view:

```sql
select
  extract(hour from event_hour at time zone 'America/New_York')::integer as hour_of_day,
  sum(events)::bigint as clicks
from private.analytics_hourly
where event_name = 'live_share_clicked'
  and event_hour >= now() - interval '30 days'
group by hour_of_day
order by hour_of_day;
```

To see how often people successfully add friends:

```sql
select
  surface,
  count(*)::bigint as additions,
  count(distinct session_hash)::bigint as sessions
from private.analytics_events
where event_name = 'friend_added'
  and occurred_at >= now() - interval '30 days'
group by surface
order by surface;
```

One submission can add several friends but counts as one addition event. Use `surface` to compare browser-local and Live activity additions.

To see balance-summary export frequency without exposing activity content:

```sql
with usage as (
  select
    count(*) filter (
      where occurred_at >= (
        date_trunc('day', now() at time zone 'America/New_York')
        at time zone 'America/New_York'
      )
    )::bigint as today_clicks,
    count(distinct session_hash) filter (
      where occurred_at >= (
        date_trunc('day', now() at time zone 'America/New_York')
        at time zone 'America/New_York'
      )
    )::bigint as today_sessions,
    count(*) filter (
      where occurred_at >= now() - interval '7 days'
    )::bigint as week_clicks,
    count(distinct session_hash) filter (
      where occurred_at >= now() - interval '7 days'
    )::bigint as week_sessions,
    count(*) filter (
      where occurred_at >= now() - interval '30 days'
    )::bigint as month_clicks,
    count(distinct session_hash) filter (
      where occurred_at >= now() - interval '30 days'
    )::bigint as month_sessions
  from private.analytics_events
  where event_name = 'summary_export_clicked'
)
select
  period as "Period",
  clicks as "Export clicks",
  sessions as "Sessions"
from usage
cross join lateral (
  values
    (1, 'Today', today_clicks, today_sessions),
    (2, 'Last 7 days', week_clicks, week_sessions),
    (3, 'Last 30 days', month_clicks, month_sessions)
) as periods(sort_order, period, clicks, sessions)
order by sort_order;
```

The saved **SplitBill - Summary Export Clicks** block in the **Home** report uses this text-first view. Repeated clicks count separately, while `Sessions` deduplicates the anonymous browser session within each period. This intentionally measures the action the person chose, even when native sharing is cancelled or image generation falls back to copied text.

These are anonymous sessions, not authenticated users. One person can create multiple sessions, a selected UI language is not proof of physical location, and offline or self-hosted development use is not measured.

## Retention and availability

Events older than 90 days are removed in bounded batches when an app-open event is recorded. The timestamp index keeps cleanup bounded as the table grows.

When a production build has no Supabase configuration, first-party analytics is disabled. GA4 is independently disabled when `VITE_GA_MEASUREMENT_ID` is blank or invalid. Development builds initialize neither provider. Browser tests explicitly use a fake measurement ID and intercept the Google tag; they do not send test events to the production GA property.
