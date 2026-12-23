begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(37);

create temporary table currency_snapshot as select '{
  "version":2,"sender":{"id":"me","name":"Maya","initials":"M","color":"#abc"},
  "group":{"id":"trip","name":"Trip","emoji":"☀","memberIds":["me","leo"],"currency":"USD",
    "rates":{"base":"USD","setAt":"2026-12-20T09:00:00.000Z","values":{"JPY":161.74,"EUR":0.93472}}},
  "friends":[{"id":"leo","name":"Leo","initials":"L","color":"#cba"}],
  "expenses":[
    {"id":"train","groupId":"trip","title":"Train","amount":340.05,"payerId":"me","splitMethod":"exact","shares":{"me":92.74,"leo":247.31},"createdAt":"2026-12-22T01:00:00.000Z",
      "original":{"currency":"JPY","amount":55000,"shares":{"me":15000,"leo":40000},"savedAt":"2026-12-22T01:00:00.000Z"}},
    {"id":"ramen","groupId":"trip","title":"Ramen","amount":46.99,"payerId":"leo","splitMethod":"equal","shares":{"me":23.5,"leo":23.49},"createdAt":"2026-12-22T02:00:00.000Z","updatedAt":"2026-12-22T03:00:00.000Z",
      "original":{"currency":"JPY","amount":7600,"savedAt":"2026-12-22T03:00:00.000Z"}},
    {"id":"stay","groupId":"trip","title":"Stay","amount":480,"payerId":"leo","splitMethod":"equal","shares":{"me":240,"leo":240},"createdAt":"2026-12-21T01:00:00.000Z"}
  ]
}'::jsonb as snapshot;

create function pg_temp.accepts(path text[], value jsonb) returns boolean language sql as
  $$ select private.is_valid_activity_snapshot(jsonb_set(snapshot, path, value)) from currency_snapshot $$;
create function pg_temp.accepts_without(variadic paths text[]) returns boolean language plpgsql as $$
declare
  changed jsonb := (select snapshot from currency_snapshot);
  path text;
begin
  foreach path in array paths loop
    changed := changed #- path::text[];
  end loop;
  return private.is_valid_activity_snapshot(changed);
end;
$$;

select ok(private.is_valid_activity_snapshot((select snapshot from currency_snapshot)), 'rates and typed amounts are accepted');
select ok(pg_temp.accepts_without('{group,rates}', '{expenses,0,original}', '{expenses,1,original}'), 'both stay optional');
select ok(pg_temp.accepts_without('{expenses,0,original}', '{expenses,1,original}'), 'rates can stay after the last entry that used them');
select ok(pg_temp.accepts_without('{group,currency}'), 'a missing main currency means US dollars');

select ok(not pg_temp.accepts('{group,rates}', 'null'), 'reject null rates');
select ok(not pg_temp.accepts('{group,rates}', '[]'), 'reject rates that are not an object');
select ok(not pg_temp.accepts('{group,rates,base}', '"XYZ"'), 'reject an unknown main currency for the rates');
select ok(not pg_temp.accepts_without('{group,rates,base}'), 'reject rates without a main currency');
select ok(not pg_temp.accepts('{group,rates,setAt}', '"yesterday"'), 'reject an unreadable time for the rates');
select ok(not pg_temp.accepts('{group,rates,setAt}', '5'), 'reject a time that is not text');
select ok(not pg_temp.accepts_without('{group,rates,values}'), 'reject rates without values');
select ok(not pg_temp.accepts('{group,rates,values,XYZ}', '2'), 'reject a rate for an unknown currency');
select ok(not pg_temp.accepts('{group,rates,values,USD}', '1'), 'reject a rate for the main currency itself');
select ok(not pg_temp.accepts('{group,rates,values,EUR}', '0'), 'reject a zero rate');
select ok(not pg_temp.accepts('{group,rates,values,EUR}', '-1'), 'reject a negative rate');
select ok(not pg_temp.accepts('{group,rates,values,EUR}', '1000001'), 'reject an enormous rate');
select ok(not pg_temp.accepts('{group,rates,values,EUR}', '"0.93"'), 'reject a rate that is not a number');

select ok(not pg_temp.accepts('{expenses,0,original}', 'null'), 'reject a null typed amount');
select ok(not pg_temp.accepts('{expenses,0,original,currency}', '"XYZ"'), 'reject an unknown typed currency');
select ok(not pg_temp.accepts_without('{expenses,0,original,currency}'), 'reject a typed amount without a currency');
select ok(not pg_temp.accepts('{expenses,1,original,amount}', '0'), 'reject a typed amount of zero');
select ok(not pg_temp.accepts('{expenses,1,original,amount}', '1000000001'), 'reject an oversized typed amount');
select ok(not pg_temp.accepts('{expenses,1,original,amount}', '"7600"'), 'reject a typed amount that is not a number');
select ok(not pg_temp.accepts('{expenses,1,original,savedAt}', '"yesterday"'), 'reject an unreadable save time');
select ok(not pg_temp.accepts_without('{expenses,1,original,savedAt}'), 'reject a typed amount without a save time');
select ok(not pg_temp.accepts('{expenses,0,original,shares}', '[]'), 'reject typed shares that are not an object');
select ok(not pg_temp.accepts('{expenses,0,original,shares}', '{"stranger":55000}'), 'reject a typed share for someone outside the activity');
select ok(not pg_temp.accepts('{expenses,0,original,shares,leo}', '39999'), 'reject typed shares that do not add up');
select ok(not pg_temp.accepts('{expenses,0,original,shares}', '{"me":-1000,"leo":56000}'), 'reject a negative typed share');
select ok(not pg_temp.accepts('{expenses,0,original,shares,leo}', '"40000"'), 'reject a typed share that is not a number');

select ok(not pg_temp.accepts_without('{group,rates,values,JPY}'), 'reject a typed amount without its rate');
select ok(not pg_temp.accepts_without('{group,rates}'), 'reject typed amounts without any rates');
select ok(not pg_temp.accepts('{expenses,1,original,currency}', '"USD"'), 'reject a typed amount in the main currency');
select ok(not pg_temp.accepts('{group,currency}', '"GBP"'), 'reject an older version changing the main currency of a mixed activity');

select ok(private.is_valid_activity_snapshot((
  select jsonb_set(jsonb_set(snapshot #- '{group,rates}' #- '{expenses,1,original}', '{expenses,0,updatedAt}', '"2026-12-23T01:00:00.000Z"'), '{group,currency}', '"GBP"')
  from currency_snapshot)), 'accept a typed amount left behind by an older version');

select ok(not has_function_privilege('anon', 'private.is_valid_activity_currencies(jsonb)', 'execute'), 'visitors cannot call the check');
select ok(not has_function_privilege('authenticated', 'private.is_valid_activity_currencies(jsonb)', 'execute'), 'signed-in users cannot call the check');

select * from finish();
rollback;
