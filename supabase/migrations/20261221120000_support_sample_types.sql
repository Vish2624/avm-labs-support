-- The team's VSoft sample types, and website tests kept off in this app only.
--
-- support_sample_types: one sample type per test or profile code, from the
-- team's "AVM Support App Test Sample Types" Excel ("SERUM", "EDTA whole
-- blood", "SERUM + EDTA whole blood + URINE"). Keyed by code and kept apart
-- from tests/profiles, so a website push (apply_website_catalog) never
-- changes it. Shown on the WOE copy and given to the AI assistant.
--
-- support_hidden_tests: website tests the team has switched off in the
-- support app (no sample type in VSoft). A website push sets tests.active
-- from the website; the trigger below keeps these codes off whatever the
-- push sends. The website itself is not touched. Support-only tests use
-- their own switch (set_support_tests_enabled) instead.

create table if not exists support_sample_types (
  code text primary key,
  kind text not null check (kind in ('test', 'profile')),
  sample_type text not null check (btrim(sample_type) <> ''),
  vsoft_name text,
  updated_at timestamptz not null default now()
);

alter table support_sample_types enable row level security;
drop policy if exists support_sample_types_select on support_sample_types;
create policy support_sample_types_select on support_sample_types
  for select using (current_user_role() in ('support', 'admin'));
drop policy if exists support_sample_types_admin_all on support_sample_types;
create policy support_sample_types_admin_all on support_sample_types
  for all using (current_user_role() = 'admin') with check (current_user_role() = 'admin');

create table if not exists support_hidden_tests (
  code text primary key,
  reason text,
  created_at timestamptz not null default now()
);

alter table support_hidden_tests enable row level security;
drop policy if exists support_hidden_tests_select on support_hidden_tests;
create policy support_hidden_tests_select on support_hidden_tests
  for select using (current_user_role() in ('support', 'admin'));
drop policy if exists support_hidden_tests_admin_all on support_hidden_tests;
create policy support_hidden_tests_admin_all on support_hidden_tests
  for all using (current_user_role() = 'admin') with check (current_user_role() = 'admin');

create or replace function keep_support_hidden_tests_off()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.active and exists (select 1 from support_hidden_tests h where upper(h.code) = upper(new.code)) then
    new.active := false;
  end if;
  return new;
end;
$$;

drop trigger if exists tests_keep_support_hidden_off on tests;
create trigger tests_keep_support_hidden_off
  before insert or update of active, code on tests
  for each row execute function keep_support_hidden_tests_off();

-- A code added to the list is switched off at once; one taken off it comes
-- back with the next website push (or a support test's own switch).
create or replace function hide_support_test_codes(p_codes text[], p_reason text default null)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  insert into support_hidden_tests (code, reason)
  select distinct upper(btrim(c)), p_reason from unnest(p_codes) as c where btrim(c) <> ''
  on conflict (code) do update set reason = coalesce(excluded.reason, support_hidden_tests.reason);
  update tests set active = false
  where active and upper(code) in (select upper(btrim(c)) from unnest(p_codes) as c);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function hide_support_test_codes(text[], text) from public, anon, authenticated;
grant execute on function hide_support_test_codes(text[], text) to service_role;
grant select, insert, update, delete on support_sample_types to service_role;
grant select, insert, update, delete on support_hidden_tests to service_role;
