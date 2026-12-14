-- Recap AI Database Audit, Cashfree Schema Alignment, Cleanup & Indexes
-- Run in Supabase Dashboard -> SQL Editor (idempotent)

-- ---------------------------------------------------------------------------
-- 1. DROP LEGACY RAZORPAY COLUMNS & DUPLICATE INDEXES
-- ---------------------------------------------------------------------------
drop index if exists public.idx_subscriptions_rzp_sub_id;

alter table public.profiles
  drop column if exists razorpay_customer_id;

alter table public.subscriptions
  drop column if exists razorpay_customer_id;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'subscriptions'
      and column_name = 'razorpay_subscription_id'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'subscriptions'
      and column_name = 'cashfree_order_id'
  ) then
    alter table public.subscriptions
      rename column razorpay_subscription_id to cashfree_order_id;
  end if;
end $$;

alter table public.subscriptions
  add column if not exists cashfree_order_id text;

alter table public.subscriptions
  add column if not exists cashfree_cf_order_id text;

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'subscriptions_razorpay_subscription_id_key'
  ) then
    alter table public.subscriptions
      rename constraint subscriptions_razorpay_subscription_id_key
      to subscriptions_cashfree_order_id_key;
  elsif not exists (
    select 1
    from pg_constraint
    where conname = 'subscriptions_cashfree_order_id_key'
  ) then
    alter table public.subscriptions
      add constraint subscriptions_cashfree_order_id_key unique (cashfree_order_id);
  end if;
end $$;

-- Ensure subscriptions.status supports Cashfree statuses cleanly
alter table public.subscriptions
  drop constraint if exists subscriptions_status_check;

alter table public.subscriptions
  add constraint subscriptions_status_check
  check (status in ('active', 'authenticated', 'pending', 'halted', 'cancelled', 'paid', 'expired', 'failed'));

-- ---------------------------------------------------------------------------
-- 2. REPLACE SINGLE-COLUMN INDEXES WITH QUERY-MATCHED COMPOSITE INDEXES
-- ---------------------------------------------------------------------------
drop index if exists public.idx_agents_user_id;
create index if not exists idx_agents_user_created
  on public.agents(user_id, created_at desc);

drop index if exists public.idx_meetings_user_id;
drop index if exists public.idx_meetings_status;
create index if not exists idx_meetings_user_created
  on public.meetings(user_id, created_at desc);
create index if not exists idx_meetings_user_status
  on public.meetings(user_id, status);

drop index if exists public.idx_subscriptions_user_id;
create index if not exists idx_subscriptions_user_updated
  on public.subscriptions(user_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- 3. ADD MISSING profiles.updated_at COLUMN & TRIGGER
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. PRESERVE CUSTOM / VECTOR AVATARS ON AUTH METADATA UPDATES
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(new.email, '@', 1)
    ),
    coalesce(
      new.raw_user_meta_data ->> 'avatar_url',
      new.raw_user_meta_data ->> 'picture'
    )
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(public.profiles.full_name, excluded.full_name),
        avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. ENFORCE SAME-OWNER INTEGRITY BETWEEN meetings AND agents (VIA TRIGGER)
-- ---------------------------------------------------------------------------
-- Keep a single FK (`meetings_agent_id_fkey`) between meetings and agents so
-- PostgREST embeds remain unambiguous, while enforcing same-owner integrity.
alter table public.meetings
  drop constraint if exists meetings_agent_same_owner_fkey;

alter table public.agents
  drop constraint if exists agents_id_user_id_key;

create or replace function public.ensure_meeting_agent_same_owner()
returns trigger
language plpgsql
as $$
declare
  agent_owner uuid;
begin
  select user_id into agent_owner
  from public.agents
  where id = new.agent_id;

  if agent_owner is null or agent_owner <> new.user_id then
    raise exception 'Meeting agent must belong to the same user';
  end if;

  return new;
end;
$$;

drop trigger if exists check_meeting_agent_owner on public.meetings;
create trigger check_meeting_agent_owner
  before insert or update on public.meetings
  for each row execute procedure public.ensure_meeting_agent_same_owner();

-- ---------------------------------------------------------------------------
-- 6. BACKFILL & ORPHAN / DUPLICATE CLEANUP
-- ---------------------------------------------------------------------------
insert into public.profiles (id, email, full_name, avatar_url)
select
  u.id,
  u.email,
  coalesce(
    u.raw_user_meta_data ->> 'full_name',
    u.raw_user_meta_data ->> 'name',
    split_part(u.email, '@', 1)
  ),
  coalesce(
    u.raw_user_meta_data ->> 'avatar_url',
    u.raw_user_meta_data ->> 'picture'
  )
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

delete from public.meetings m
using public.agents a
where m.agent_id = a.id
  and m.user_id <> a.user_id;

delete from public.subscriptions s
where s.id in (
  select id from (
    select
      id,
      row_number() over (partition by user_id order by updated_at desc, created_at desc) as rn
    from public.subscriptions
  ) ranked
  where ranked.rn > 1
);
