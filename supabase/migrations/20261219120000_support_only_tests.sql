-- Support-only tests: tests the support team sells that the website doesn't list (or lists but hides). They live only
-- here: added, imported from the team's master Excel and edited in Admin -> Support tests, never sent by the website,
-- and never put into a profile (profiles stay exactly the website's). Search, the quote, the WhatsApp reply and the AI
-- assistant read them like any other test.
--
--   tests.support_only       true for these tests (website_id stays null)
--   tests.support_enabled    the test's own on/off switch
--   tests.active             what everything already reads: support_enabled AND the master switch. Kept in step by the
--                            functions below, so the switches work for every screen (and for older app versions).
--   support_catalog_settings one row; tests_enabled is the master switch. Starts off: nothing reaches the team until an
--                            admin switches it on.
--   test_prices.service_type set per location, like the website's: a test can be IST (in_house) at one location and
--                            OST (outsource) at another. Moved with set_support_tests_service_type().
--   test_aliases.source      'support' for a support test's other names (replaced when the test is saved/imported;
--                            aliases the team adds on the Aliases page keep source null and are never touched).
--   tests.code               unique among website tests and, case-insensitively, among support tests — but a support
--                            test may share the lab's code with a website test (the website hides most outsourced tests).
--
-- apply_website_catalog() is changed so a push never touches support-only tests: it no longer refuses to run while they
-- exist, leaves their prices alone, and never links one into a special profile or an old alias. Everything a push does
-- to website tests is unchanged.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------
alter table tests add column if not exists support_only boolean not null default false;
alter table tests add column if not exists support_enabled boolean not null default true;
alter table tests drop constraint if exists tests_support_only_not_website;
alter table tests add constraint tests_support_only_not_website check (not (support_only and website_id is not null));

-- ---------------------------------------------------------------------------
-- Codes: drop the table-wide unique constraint on tests.code (whatever it's called), then keep codes unique among
-- website tests and, ignoring case, among support-only tests.
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.tests'::regclass
      and con.contype = 'u'
      and con.conkey = array[(select attnum from pg_attribute where attrelid = 'public.tests'::regclass and attname = 'code')]
  loop
    execute format('alter table public.tests drop constraint %I', r.conname);
  end loop;
end $$;

create unique index if not exists tests_code_catalog_key on tests (code) where not support_only;
create unique index if not exists tests_code_support_key on tests (upper(code)) where support_only;

-- ---------------------------------------------------------------------------
-- Alias source 'support' (replaces the check constraint on test_aliases.source, whatever it's called).
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.test_aliases'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%source%'
  loop
    execute format('alter table public.test_aliases drop constraint %I', r.conname);
  end loop;
end $$;

alter table test_aliases add constraint test_aliases_source_check
  check (source in ('website', 'legacy', 'support'));

-- ---------------------------------------------------------------------------
-- The master switch. Starts off.
-- ---------------------------------------------------------------------------
create table if not exists support_catalog_settings (
  id smallint primary key default 1 check (id = 1),
  tests_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into support_catalog_settings (id, tests_enabled) values (1, false) on conflict (id) do nothing;

alter table support_catalog_settings enable row level security;
drop policy if exists support_catalog_settings_select on support_catalog_settings;
create policy support_catalog_settings_select on support_catalog_settings
  for select using (current_user_role() in ('support', 'admin'));
drop policy if exists support_catalog_settings_admin_all on support_catalog_settings;
create policy support_catalog_settings_admin_all on support_catalog_settings
  for all using (current_user_role() = 'admin') with check (current_user_role() = 'admin');

create or replace function support_tests_master_on()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce((select tests_enabled from support_catalog_settings where id = 1), false);
$$;

-- Master switch: on shows every support test whose own switch is on; off hides them all. Nothing is deleted.
create or replace function set_support_tests_master(p_enabled boolean)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if p_enabled is null then
    raise exception 'The master switch must be on or off';
  end if;
  update support_catalog_settings set tests_enabled = p_enabled, updated_at = now() where id = 1;
  update tests set active = (support_enabled and p_enabled)
  where support_only and active is distinct from (support_enabled and p_enabled);
end;
$$;

-- One or more support tests' own switches. Returns how many tests were changed.
create or replace function set_support_tests_enabled(p_ids uuid[], p_enabled boolean)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if p_enabled is null then
    raise exception 'A test must be switched on or off';
  end if;
  if exists (select 1 from unnest(p_ids) as i(id) where not exists (select 1 from tests t where t.id = i.id and t.support_only)) then
    raise exception 'Only support-only tests can be switched here';
  end if;
  update tests set support_enabled = p_enabled, active = p_enabled and support_tests_master_on()
  where id = any(p_ids) and support_only;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Moves support tests between IST (in_house) and OST (outsource): at every location, or only at p_location_codes.
-- Returns how many location prices changed.
create or replace function set_support_tests_service_type(p_ids uuid[], p_service text, p_location_codes text[] default null)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if p_service is null or p_service not in ('in_house', 'outsource') then
    raise exception 'Unknown service type %', p_service;
  end if;
  if exists (select 1 from unnest(p_ids) as i(id) where not exists (select 1 from tests t where t.id = i.id and t.support_only)) then
    raise exception 'Only support-only tests can be moved between IST and OST';
  end if;
  update test_prices p
  set service_type = p_service
  from locations l
  where l.id = p.location_id
    and p.test_id = any(p_ids)
    and p.effective_to is null
    and (p_location_codes is null or l.code = any(p_location_codes))
    and p.service_type <> p_service;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Saving one support-only test: the test, its prices and its other names in one go.
-- p_id null adds a test; otherwise it must be a support-only test. A key left out of p keeps what the test has
-- (so a re-import from Excel keeps report times, sample, short name and the on/off switch set in the app); a key
-- present replaces it.
--   p: { code, name, shortName?, category?, description?, sample?, active?, otherNames?: [text],
--        prices: [{ locationCode, price, serviceType: 'in_house' | 'outsource', tat? }] }
-- Prices are major units (e.g. 125.5), converted to the currency's minor unit (lib/pricing/money.ts: BHD 3 decimals,
-- else 2). A location left out isn't offered there. Other names become aliases with source 'support'.
-- ---------------------------------------------------------------------------
create or replace function save_support_test(p_id uuid, p jsonb)
returns uuid
language plpgsql
set search_path = public, extensions, pg_temp
as $$
declare
  v_id uuid := p_id;
  v_code text := btrim(coalesce(p->>'code', ''));
  v_name text := btrim(coalesce(p->>'name', ''));
  v_enabled boolean;
  v_old_tats jsonb;
  x jsonb;
begin
  if v_code = '' or v_name = '' then
    raise exception 'A test needs a code and a name';
  end if;
  if exists (select 1 from tests where support_only and upper(code) = upper(v_code) and id is distinct from v_id) then
    raise exception 'Another support test already uses the code %', v_code;
  end if;
  if jsonb_typeof(p->'prices') is distinct from 'array' or jsonb_array_length(p->'prices') = 0 then
    raise exception '% needs a price for at least one location', v_code;
  end if;
  for x in select * from jsonb_array_elements(p->'prices') loop
    if not exists (select 1 from locations where code = x->>'locationCode') then
      raise exception '%: unknown location %', v_code, x->>'locationCode';
    end if;
    if coalesce(x->>'serviceType', '') not in ('in_house', 'outsource') then
      raise exception '%: % needs IST or OST', v_code, x->>'locationCode';
    end if;
    if coalesce((x->>'price')::numeric, 0) <= 0 then
      raise exception '%: the price at % must be more than 0', v_code, x->>'locationCode';
    end if;
  end loop;
  if (select count(*) from jsonb_array_elements(p->'prices')) <>
     (select count(distinct e->>'locationCode') from jsonb_array_elements(p->'prices') e) then
    raise exception '%: each location can have only one price', v_code;
  end if;

  if v_id is null then
    v_enabled := coalesce((p->>'active')::boolean, true);
    insert into tests (code, official_name, short_name, category, description, active, support_only, support_enabled, details)
    values (v_code, v_name, nullif(btrim(p->>'shortName'), ''), nullif(btrim(p->>'category'), ''),
            nullif(btrim(p->>'description'), ''), v_enabled and support_tests_master_on(), true, v_enabled,
            jsonb_strip_nulls(jsonb_build_object('sample', nullif(btrim(p->>'sample'), ''))))
    returning id into v_id;
  else
    select coalesce((p->>'active')::boolean, support_enabled) into v_enabled from tests where id = v_id and support_only;
    if not found then
      raise exception 'That isn''t a support-only test';
    end if;
    update tests
    set code = v_code,
        official_name = v_name,
        short_name = case when p ? 'shortName' then nullif(btrim(p->>'shortName'), '') else short_name end,
        category = case when p ? 'category' then nullif(btrim(p->>'category'), '') else category end,
        description = case when p ? 'description' then nullif(btrim(p->>'description'), '') else description end,
        details = case when p ? 'sample'
                       then jsonb_strip_nulls(details || jsonb_build_object('sample', nullif(btrim(p->>'sample'), '')))
                       else details end,
        support_enabled = v_enabled,
        active = v_enabled and support_tests_master_on()
    where id = v_id;
  end if;

  -- Report times: a price without a "tat" key keeps the location's current one.
  select jsonb_object_agg(l.code, tp.tat_text) into v_old_tats
  from test_prices tp join locations l on l.id = tp.location_id
  where tp.test_id = v_id;

  delete from test_prices where test_id = v_id;
  insert into test_prices (test_id, location_id, service_type, price, currency_code, tat_text)
  select v_id, l.id, e->>'serviceType',
         round((e->>'price')::numeric * case l.currency_code when 'BHD' then 1000 else 100 end)::integer,
         l.currency_code,
         case when e ? 'tat' then btrim(coalesce(e->>'tat', ''))
              else coalesce(v_old_tats->>(e->>'locationCode'), '') end
  from jsonb_array_elements(p->'prices') e
  join locations l on l.code = e->>'locationCode';

  if p ? 'otherNames' then
    delete from test_aliases where test_id = v_id and source = 'support';
    insert into test_aliases (test_id, alias, normalized_alias, alias_type, confidence, active, source)
    select distinct on (normalize_alias(a)) v_id, btrim(a), normalize_alias(a), 'other', 100, true, 'support'
    from jsonb_array_elements_text(p->'otherNames') with ordinality as t(a, n)
    where normalize_alias(a) <> ''
    order by normalize_alias(a), n
    on conflict (test_id, alias) do nothing;
  end if;

  return v_id;
end;
$$;

-- Importing many at once (the master Excel): each item is saved like save_support_test(), matched to an existing
-- support test by code (ignoring case). All or nothing. Returns { added, updated }.
create or replace function import_support_tests(p_items jsonb)
returns jsonb
language plpgsql
set search_path = public, extensions, pg_temp
as $$
declare
  v_item jsonb;
  v_id uuid;
  v_added integer := 0;
  v_updated integer := 0;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Nothing to import';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_id := null;
    select id into v_id from tests where support_only and upper(code) = upper(btrim(coalesce(v_item->>'code', '')));
    perform save_support_test(v_id, v_item);
    if v_id is null then v_added := v_added + 1; else v_updated := v_updated + 1; end if;
  end loop;
  return jsonb_build_object('added', v_added, 'updated', v_updated);
end;
$$;

revoke all on function support_tests_master_on() from public, anon, authenticated;
revoke all on function set_support_tests_master(boolean) from public, anon, authenticated;
revoke all on function set_support_tests_enabled(uuid[], boolean) from public, anon, authenticated;
revoke all on function set_support_tests_service_type(uuid[], text, text[]) from public, anon, authenticated;
revoke all on function save_support_test(uuid, jsonb) from public, anon, authenticated;
revoke all on function import_support_tests(jsonb) from public, anon, authenticated;
grant execute on function support_tests_master_on() to service_role;
grant execute on function set_support_tests_master(boolean) to service_role;
grant execute on function set_support_tests_enabled(uuid[], boolean) to service_role;
grant execute on function set_support_tests_service_type(uuid[], text, text[]) to service_role;
grant execute on function save_support_test(uuid, jsonb) to service_role;
grant execute on function import_support_tests(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- The website push, unchanged for website tests; support-only tests are left alone.
-- ---------------------------------------------------------------------------
create or replace function apply_website_catalog(secret text, snapshot jsonb, fingerprints jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_version integer;
  v_counts jsonb;
begin
  perform check_website_push_secret(secret);
  -- One push at a time.
  perform 1 from website_sync where id = 1 for update;

  if (snapshot->>'format') is distinct from '1' then
    raise exception 'The support app doesn''t know this catalogue format (%)', snapshot->>'format';
  end if;
  if jsonb_array_length(coalesce(snapshot->'tests', '[]')) = 0
     or jsonb_array_length(coalesce(snapshot->'profiles', '[]')) = 0 then
    raise exception 'The catalogue is empty';
  end if;
  if exists (select 1 from tests where website_id is null and not support_only) or exists (select 1 from profiles where website_id is null) then
    raise exception 'The old catalogue is still in the support app: run supabase/scripts/switch_to_website_catalog.sql first';
  end if;

  -- Where each country's prices go, and the currency's minor unit (lib/pricing/money.ts: BHD 3 decimals, else 2).
  create temp table w_loc on commit drop as
    select l.id as location_id, m.country, l.currency_code,
           case l.currency_code when 'BHD' then 1000 else 100 end as unit
    from (values ('AE', 'DUB'), ('SA', 'RUH'), ('SA', 'KHO'), ('BH', 'BAH')) as m(country, code)
    join locations l on l.code = m.code;

  -- Tests. The code shown is the lab's code when it has a unique one, else the website id.
  create temp table w_tests on commit drop as
    select x.wid, x.j,
           case when x.lab_code is not null and count(*) over (partition by upper(x.lab_code)) = 1
                then x.lab_code else x.wid end as code,
           (select c->>'label' from jsonb_array_elements(snapshot->'categories'->'tests') c
            where c->>'id' = x.j->'categories'->>0) as category
    from (select t->>'id' as wid, t as j, nullif(btrim(t->>'code'), '') as lab_code
          from jsonb_array_elements(snapshot->'tests') t) x;

  delete from tests where website_id is not null and website_id not in (select wid from w_tests);

  insert into tests (website_id, code, official_name, short_name, category, description, active, details)
  select wid, code, j->>'name', nullif(j->>'short', ''), category, nullif(j->>'about', ''), (j->>'live')::boolean,
         j - array['id', 'name', 'short', 'about', 'live']
  from w_tests
  on conflict (website_id) do update set
    code = excluded.code, official_name = excluded.official_name, short_name = excluded.short_name,
    category = excluded.category, description = excluded.description, active = excluded.active,
    details = excluded.details
  where (tests.code, tests.official_name, tests.short_name, tests.category, tests.description, tests.active, tests.details)
    is distinct from
        (excluded.code, excluded.official_name, excluded.short_name, excluded.category, excluded.description,
         excluded.active, excluded.details);

  -- Test prices: one current row per test, location and service type.
  create temp table w_tprice on commit drop as
    select te.id as test_id, l.location_id,
           case when (w.j->>'crl')::boolean then 'outsource' else 'in_house' end as service_type,
           round((w.j->'prices'->>l.country)::numeric * l.unit)::integer as price,
           l.currency_code, coalesce(w.j->'tats'->>l.country, '') as tat
    from w_tests w
    join tests te on te.website_id = w.wid
    cross join w_loc l
    where coalesce((w.j->'prices'->>l.country)::numeric, 0) > 0;

  -- Website tests' prices only: support-only tests keep theirs.
  delete from test_prices p
  using tests te
  where te.id = p.test_id and te.website_id is not null
    and (p.effective_to is not null
         or not exists (select 1 from w_tprice x
                        where x.test_id = p.test_id and x.location_id = p.location_id
                          and x.service_type = p.service_type));

  update test_prices p
  set price = x.price, currency_code = x.currency_code, tat_text = x.tat, availability = 'available'
  from w_tprice x
  where x.test_id = p.test_id and x.location_id = p.location_id and x.service_type = p.service_type
    and (p.price, p.currency_code, p.tat_text, p.availability) is distinct from (x.price, x.currency_code, x.tat, 'available');

  insert into test_prices (test_id, location_id, service_type, price, currency_code, tat_text)
  select x.test_id, x.location_id, x.service_type, x.price, x.currency_code, x.tat
  from w_tprice x
  where not exists (select 1 from test_prices p
                    where p.test_id = x.test_id and p.location_id = x.location_id and p.service_type = x.service_type);

  -- Profiles and special profiles. A profile shows the lab's code when it has a unique one, else its website id; a
  -- special profile shows special-<id>.
  create temp table w_prof on commit drop as
    select x.kind, x.wid, x.j,
           case when x.kind = 'special' then 'special-' || x.wid
                when x.lab_code is not null and count(*) over (partition by x.kind, upper(x.lab_code)) = 1 then x.lab_code
                else x.wid end as code
    from (select 'profile'::text as kind, p->>'id' as wid, p as j, nullif(btrim(p->>'code'), '') as lab_code
          from jsonb_array_elements(snapshot->'profiles') p
          union all
          select 'special', s->>'id', s, null
          from jsonb_array_elements(coalesce(snapshot->'specials', '[]')) s) x;

  delete from profiles pr
  where pr.website_id is not null
    and not exists (select 1 from w_prof w where w.kind = pr.website_kind and w.wid = pr.website_id);

  insert into profiles (website_kind, website_id, code, name, description, active, details)
  select kind, wid, code, j->>'name', nullif(j->>'tagline', ''), (j->>'live')::boolean,
         j - array['id', 'name', 'tagline', 'live']
  from w_prof
  on conflict (website_kind, website_id) do update set
    code = excluded.code, name = excluded.name, description = excluded.description, active = excluded.active,
    details = excluded.details
  where (profiles.code, profiles.name, profiles.description, profiles.active, profiles.details)
    is distinct from (excluded.code, excluded.name, excluded.description, excluded.active, excluded.details);

  -- A profile's tests: every test it has, its included profiles' too. A special profile's tests are names typed on
  -- the website: each is linked to the one test with that name, lab code or short name, if exactly one has it.
  create temp table w_ptests on commit drop as
    select distinct pr.id as profile_id, te.id as test_id
    from w_prof w
    join profiles pr on pr.website_kind = w.kind and pr.website_id = w.wid
    cross join lateral jsonb_array_elements_text(w.j->'tests') as tid
    join tests te on te.website_id = tid
    where w.kind = 'profile';

  insert into w_ptests (profile_id, test_id)
  with names as (
    select te.id, normalize_alias(n) as n
    from tests te
    cross join lateral unnest(array[te.official_name, te.short_name, te.details->>'code']) as n
    where coalesce(n, '') <> '' and te.website_id is not null
  ),
  unique_names as (
    select n, (array_agg(distinct id))[1] as test_id from names group by n having count(distinct id) = 1
  ),
  items as (
    select pr.id as profile_id, normalize_alias(item) as n
    from w_prof w
    join profiles pr on pr.website_kind = w.kind and pr.website_id = w.wid
    cross join lateral jsonb_array_elements(w.j->'groups') as g
    cross join lateral jsonb_array_elements_text(g->'items') as item
    where w.kind = 'special'
  )
  select distinct i.profile_id, u.test_id from items i join unique_names u on u.n = i.n;

  delete from profile_tests pt
  using profiles pr
  where pt.profile_id = pr.id and pr.website_id is not null
    and not exists (select 1 from w_ptests x where x.profile_id = pt.profile_id and x.test_id = pt.test_id);

  insert into profile_tests (profile_id, test_id)
  select profile_id, test_id from w_ptests
  on conflict (profile_id, test_id) do nothing;

  -- Profile prices, like test prices; report times are the website's (a profile's longest test, 7 days for special).
  create temp table w_pprice on commit drop as
    select pr.id as profile_id, l.location_id,
           case when w.kind = 'special' then 'outsource' else 'in_house' end as service_type,
           round((w.j->'prices'->>l.country)::numeric * l.unit)::integer as price,
           l.currency_code, coalesce(w.j->'tats'->>l.country, '') as tat
    from w_prof w
    join profiles pr on pr.website_kind = w.kind and pr.website_id = w.wid
    cross join w_loc l
    where coalesce((w.j->'prices'->>l.country)::numeric, 0) > 0;

  delete from profile_prices p
  where p.effective_to is not null
     or not exists (select 1 from w_pprice x
                    where x.profile_id = p.profile_id and x.location_id = p.location_id
                      and x.service_type = p.service_type);

  update profile_prices p
  set price = x.price, currency_code = x.currency_code, tat_text = x.tat, availability = 'available'
  from w_pprice x
  where x.profile_id = p.profile_id and x.location_id = p.location_id and x.service_type = p.service_type
    and (p.price, p.currency_code, p.tat_text, p.availability) is distinct from (x.price, x.currency_code, x.tat, 'available');

  insert into profile_prices (profile_id, location_id, service_type, price, currency_code, tat_text)
  select x.profile_id, x.location_id, x.service_type, x.price, x.currency_code, x.tat
  from w_pprice x
  where not exists (select 1 from profile_prices p
                    where p.profile_id = x.profile_id and p.location_id = x.location_id
                      and p.service_type = x.service_type);

  -- The website's own other names for each test, first: "also known as" names, the lab code and lab short name,
  -- unless they're just the name, short name or code the search already matches.
  create temp table w_alias on commit drop as
    select distinct on (te.id, a.alias) te.id as test_id, a.alias, a.alias_type
    from w_tests w
    join tests te on te.website_id = w.wid
    cross join lateral (
      select btrim(x) as alias, 'other' as alias_type, 1 as pick
      from unnest(string_to_array(coalesce(w.j->>'aka', ''), ',')) as x
      union all select btrim(coalesce(w.j->>'code', '')), 'abbreviation', 2
      union all select btrim(coalesce(w.j->>'shortName', '')), 'abbreviation', 3
    ) a
    where normalize_alias(a.alias) <> ''
      and normalize_alias(a.alias) not in (normalize_alias(te.official_name), normalize_alias(te.short_name),
                                           normalize_alias(te.code))
    order by te.id, a.alias, a.pick;

  delete from test_aliases ta
  where ta.source = 'website'
    and not exists (select 1 from w_alias x where x.test_id = ta.test_id and x.alias = ta.alias);

  insert into test_aliases (test_id, alias, normalized_alias, alias_type, confidence, active, source)
  select test_id, alias, normalize_alias(alias), alias_type, 100, true, 'website' from w_alias
  on conflict (test_id, alias) do nothing;

  -- Then the team's old aliases: each linked to the test with the same lab code, else the same name, only when
  -- exactly one test matches. The rest wait, unlinked, for a test that matches in a later push.
  with by_code as (
    select la.id, (array_agg(distinct te.id))[1] as test_id
    from legacy_aliases la
    join tests te on upper(nullif(btrim(te.details->>'code'), '')) = upper(btrim(la.old_code))
                 and te.website_id is not null
    where la.linked_test_id is null
    group by la.id
    having count(distinct te.id) = 1
  ),
  by_name as (
    select la.id, (array_agg(distinct te.id))[1] as test_id
    from legacy_aliases la
    join tests te on normalize_alias(la.old_name) in (normalize_alias(te.official_name), normalize_alias(te.short_name))
                 and te.website_id is not null
    where la.linked_test_id is null and normalize_alias(la.old_name) <> ''
      and la.id not in (select id from by_code)
    group by la.id
    having count(distinct te.id) = 1
  ),
  matched as (select * from by_code union all select * from by_name)
  update legacy_aliases la set linked_test_id = m.test_id from matched m where la.id = m.id;

  insert into test_aliases (test_id, alias, normalized_alias, alias_type, confidence, active, source)
  select la.linked_test_id, la.alias, normalize_alias(la.alias), la.alias_type, la.confidence, la.active, 'legacy'
  from legacy_aliases la
  where la.linked_test_id is not null
  on conflict (test_id, alias) do nothing;

  v_counts := jsonb_build_object(
    'tests', (select count(*) from w_tests),
    'profiles', (select count(*) from w_prof where kind = 'profile'),
    'specials', (select count(*) from w_prof where kind = 'special'),
    'legacyAliasesLinked', (select count(*) from legacy_aliases where linked_test_id is not null),
    'legacyAliasesUnlinked', (select count(*) from legacy_aliases where linked_test_id is null)
  );

  update website_sync
  set version = version + 1, pushed_at = now(), fingerprints = apply_website_catalog.fingerprints,
      snapshot = apply_website_catalog.snapshot, counts = v_counts,
      rules = apply_website_catalog.snapshot->'regions'
  where id = 1
  returning version into v_version;

  insert into audit_log (action, entity, new_value)
  values ('website_push', 'catalog', v_counts || jsonb_build_object('version', v_version));

  return jsonb_build_object('version', v_version, 'pushed_at', now(), 'counts', v_counts);
end;
$$;


grant execute on function apply_website_catalog(text, jsonb, jsonb) to anon, authenticated, service_role;
