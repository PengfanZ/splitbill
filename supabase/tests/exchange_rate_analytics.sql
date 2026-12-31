begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(4);
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.78"}', true);
select public.record_analytics_event(event_name, surface, 'aaaabbbbccccddddeeeeffff00003333', 'en')
from unnest(array[
  'foreign_expense_added',
  'foreign_settlement_recorded',
  'exchange_rate_changed',
  'view_currency_selected'
]) event_name
cross join unnest(array['local','live']) surface;
select is((select count(*) from private.analytics_events where session_hash = extensions.digest('aaaabbbbccccddddeeeeffff00003333','sha256')), 8::bigint, 'all exchange rate events are accepted on local and live surfaces');
select is((select count(distinct event_name) from private.analytics_events where session_hash = extensions.digest('aaaabbbbccccddddeeeeffff00003333','sha256')), 4::bigint, 'all four exchange rate event names are stored');
select is((select count(*) from private.analytics_events where session_hash = extensions.digest('aaaabbbbccccddddeeeeffff00003333','sha256') and currency is null and locale = 'en'), 8::bigint, 'exchange rate events carry only the shared coarse fields');
select public.record_analytics_event(event_name, 'local', 'aaaabbbbccccddddeeeeffff00004444', 'en', 'JPY')
from unnest(array[
  'foreign_expense_added',
  'foreign_settlement_recorded',
  'exchange_rate_changed',
  'view_currency_selected'
]) event_name;
select is((select count(*) from private.analytics_events where session_hash = extensions.digest('aaaabbbbccccddddeeeeffff00004444','sha256')), 0::bigint, 'exchange rate events are rejected when they name a currency');
select * from finish();
rollback;
