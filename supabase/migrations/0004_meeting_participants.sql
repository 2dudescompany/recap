-- Recap AI Multi-User Meetings, Invite Links & Shared Access RLS
-- Run in Supabase Dashboard -> SQL Editor (idempotent)

-- ---------------------------------------------------------------------------
-- 1. ADD INVITE TOKEN TO MEETINGS
-- ---------------------------------------------------------------------------
alter table public.meetings
  add column if not exists invite_token text;

update public.meetings
set invite_token = encode(gen_random_bytes(12), 'hex')
where invite_token is null;

alter table public.meetings
  alter column invite_token set default encode(gen_random_bytes(12), 'hex');

alter table public.meetings
  alter column invite_token set not null;

create unique index if not exists idx_meetings_invite_token
  on public.meetings(invite_token);

-- ---------------------------------------------------------------------------
-- 2. CREATE MEETING PARTICIPANTS TABLE
-- ---------------------------------------------------------------------------
create table if not exists public.meeting_participants (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'participant'
    check (role in ('host', 'participant')),
  joined_at timestamptz not null default now(),
  unique (meeting_id, user_id)
);

create index if not exists idx_meeting_participants_user_id
  on public.meeting_participants(user_id, joined_at desc);

create index if not exists idx_meeting_participants_meeting_id
  on public.meeting_participants(meeting_id, joined_at asc);

-- Backfill existing meeting owners as host participants
insert into public.meeting_participants (meeting_id, user_id, role)
select id, user_id, 'host'
from public.meetings
on conflict (meeting_id, user_id) do nothing;

-- Automatically register the meeting creator as 'host' in meeting_participants
create or replace function public.handle_new_meeting_participant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.meeting_participants (meeting_id, user_id, role)
  values (new.id, new.user_id, 'host')
  on conflict (meeting_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists add_meeting_host_participant on public.meetings;
create trigger add_meeting_host_participant
  after insert on public.meetings
  for each row execute procedure public.handle_new_meeting_participant();

-- ---------------------------------------------------------------------------
-- 3. NON-RECURSIVE SECURITY DEFINER HELPERS FOR RLS
-- ---------------------------------------------------------------------------
create or replace function public.is_meeting_host(
  target_meeting_id uuid,
  target_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.meetings m
    where m.id = target_meeting_id
      and m.user_id = target_user_id
  );
$$;

create or replace function public.is_meeting_participant(
  target_meeting_id uuid,
  target_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.meeting_participants mp
    where mp.meeting_id = target_meeting_id
      and mp.user_id = target_user_id
  );
$$;

create or replace function public.can_view_agent_for_shared_meeting(
  target_agent_id uuid,
  target_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.meetings m
    join public.meeting_participants mp on mp.meeting_id = m.id
    where m.agent_id = target_agent_id
      and mp.user_id = target_user_id
  );
$$;

create or replace function public.shares_meeting_with(
  target_profile_id uuid,
  viewer_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.meetings m
    where (
      m.user_id = target_profile_id
      or exists (
        select 1
        from public.meeting_participants mp1
        where mp1.meeting_id = m.id
          and mp1.user_id = target_profile_id
      )
    )
    and (
      m.user_id = viewer_user_id
      or exists (
        select 1
        from public.meeting_participants mp2
        where mp2.meeting_id = m.id
          and mp2.user_id = viewer_user_id
      )
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- 4. RLS POLICIES FOR SHARED MEETINGS, PARTICIPANTS, AGENTS & PROFILES
-- ---------------------------------------------------------------------------
alter table public.meeting_participants enable row level security;

drop policy if exists "Users can view participants of accessible meetings"
  on public.meeting_participants;
create policy "Users can view participants of accessible meetings"
  on public.meeting_participants for select
  using (
    auth.uid() = user_id
    or public.is_meeting_host(meeting_id, auth.uid())
    or public.is_meeting_participant(meeting_id, auth.uid())
  );

drop policy if exists "Hosts can insert own meeting participant row"
  on public.meeting_participants;
create policy "Hosts can insert own meeting participant row"
  on public.meeting_participants for insert
  with check (
    auth.uid() = user_id
    and public.is_meeting_host(meeting_id, auth.uid())
  );

drop policy if exists "Users can leave or hosts can remove participants"
  on public.meeting_participants;
create policy "Users can leave or hosts can remove participants"
  on public.meeting_participants for delete
  using (
    (auth.uid() = user_id and not public.is_meeting_host(meeting_id, auth.uid()))
    or public.is_meeting_host(meeting_id, auth.uid())
  );

-- Meetings: host OR joined participants can view and update; only host can create/delete
drop policy if exists "Users can view own meetings" on public.meetings;
drop policy if exists "Users can view own or joined meetings" on public.meetings;
create policy "Users can view own or joined meetings"
  on public.meetings for select
  using (
    auth.uid() = user_id
    or public.is_meeting_participant(id, auth.uid())
  );

drop policy if exists "Users can update own meetings" on public.meetings;
drop policy if exists "Users can update own or joined meetings" on public.meetings;
create policy "Users can update own or joined meetings"
  on public.meetings for update
  using (
    auth.uid() = user_id
    or public.is_meeting_participant(id, auth.uid())
  )
  with check (
    auth.uid() = user_id
    or public.is_meeting_participant(id, auth.uid())
  );

-- Agents: allow meeting participants to read the meeting's AI agent persona
drop policy if exists "Users can view own agents" on public.agents;
drop policy if exists "Users can view own or meeting-shared agents" on public.agents;
create policy "Users can view own or meeting-shared agents"
  on public.agents for select
  using (
    auth.uid() = user_id
    or public.can_view_agent_for_shared_meeting(id, auth.uid())
  );

-- Profiles: allow co-participants in a shared meeting to see each other's name & avatar
drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users can view own or co-participant profiles" on public.profiles;
create policy "Users can view own or co-participant profiles"
  on public.profiles for select
  using (
    auth.uid() = id
    or public.shares_meeting_with(id, auth.uid())
  );
