-- Inner Compass: personal speech corrections for voice input.
-- When speech-to-text mishears someone and they fix it, we remember
-- "heard X -> meant Y" so it can be fixed automatically next time and shared
-- with the companion as context. Private to each user.
-- Shared-project safe: ic_ prefix, public schema, RLS deny-by-default.

create table if not exists public.ic_speech_corrections (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  -- Normalised (lower-case, no punctuation) words the speech-to-text produced.
  heard       text not null check (char_length(heard) between 1 and 200),
  -- What the person actually meant.
  meant       text not null check (char_length(meant) between 1 and 200),
  -- How many times this fix has been confirmed. Auto-fixing starts at 2.
  times       integer not null default 1 check (times >= 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, heard)
);

alter table public.ic_speech_corrections enable row level security;

-- Each user can only see/create/edit/delete their OWN corrections.
drop policy if exists "ic_speech_select_own" on public.ic_speech_corrections;
create policy "ic_speech_select_own"
  on public.ic_speech_corrections for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "ic_speech_insert_own" on public.ic_speech_corrections;
create policy "ic_speech_insert_own"
  on public.ic_speech_corrections for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "ic_speech_update_own" on public.ic_speech_corrections;
create policy "ic_speech_update_own"
  on public.ic_speech_corrections for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "ic_speech_delete_own" on public.ic_speech_corrections;
create policy "ic_speech_delete_own"
  on public.ic_speech_corrections for delete
  to authenticated
  using (auth.uid() = user_id);

create index if not exists ic_speech_user_times_idx
  on public.ic_speech_corrections (user_id, times desc);

drop trigger if exists ic_speech_set_updated_at on public.ic_speech_corrections;
create trigger ic_speech_set_updated_at
  before update on public.ic_speech_corrections
  for each row execute function public.ic_set_updated_at();
