-- =====================================================================================================
-- CLIFFHANGER — COMPLETE DATABASE SETUP  (paste this whole file into Supabase > SQL Editor > New query > Run)
-- Fixes:  "Could not find the table 'public.projects' in the schema cache"
-- Safe to run more than once: every statement is idempotent (create ... if not exists / drop policy if exists).
-- Creates: 16 tables, foreign keys, indexes, Row Level Security on every table, ownership helper functions,
--          AI usage-limit functions, profile trigger, storage buckets ('covers' public, 'project-files' private) + policies.
-- Make sure you run it in the SAME Supabase project as the URL in config.js (project ref ybexcpvvlxulgmgqtpxw).
-- =====================================================================================================


-- ======================= 20261124000001_core_schema.sql =======================
-- Cliffhanger 01: core schema. Idempotent: safe to run on a new OR an existing database (nothing is dropped except policies, which are re-created).
create table if not exists projects(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 title text not null, type text default 'Movie', description text, genre text, logline text, synopsis text, summary text,
 director text, writer text, company text, year text, language text, audience text, runtime text, episode_count text,
 theme text, setting text, status text default 'Draft', cover_url text, deleted_at timestamptz,
 created_at timestamptz default now(), updated_at timestamptz default now());
create table if not exists episodes(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null references projects on delete cascade, number int default 1, title text, description text, storyline text,
 status text default 'Idea', notes text, created_at timestamptz default now());
create table if not exists documents(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null references projects on delete cascade, episode_id uuid references episodes on delete cascade,
 title text default 'Untitled', content text default '', word_count int default 0,
 created_at timestamptz default now(), updated_at timestamptz default now());
create table if not exists characters(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null references projects on delete cascade, name text, photo_url text, age text, gender text, personality text,
 background text, appearance text, strengths text, weaknesses text, goals text, fears text, relationships text, introduction text,
 arc_begin text, arc_middle text, arc_end text, key_moments text, dialogue_samples text, episodes_scenes text, created_at timestamptz default now());
create table if not exists scenes(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null references projects on delete cascade, episode_id uuid references episodes on delete set null,
 number int default 1, title text, location text, int_ext text, time_of_day text, characters_involved text, description text,
 action text, dialogue text, purpose text, tone text, status text default 'Idea', created_at timestamptz default now());
alter table scenes add column if not exists camera_shot text;
alter table scenes add column if not exists camera_notes text;
alter table scenes add column if not exists storyboard_url text;
create table if not exists dialogues(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null references projects on delete cascade, character text, scene_ref text, tone text, scene_description text,
 text text, notes text, version int default 1, created_at timestamptz default now());
create table if not exists ideas(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid references projects on delete set null, title text, kind text default 'Idea', genre text, tags text, description text,
 image_url text, favourite boolean default false, created_at timestamptz default now());
create table if not exists notes(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null references projects on delete cascade, title text, category text default 'Research', tags text, body text,
 created_at timestamptz default now());
create index if not exists documents_project_idx on documents(project_id, updated_at desc);
create index if not exists scenes_project_idx on scenes(project_id, number);
create index if not exists episodes_project_idx on episodes(project_id, number);

-- Ownership helpers (security definer, read-only): used by RLS so a user can never attach rows to someone else's project/document.
create or replace function public.owns_project(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = pid and p.user_id = auth.uid()) $$;
create or replace function public.owns_document(did uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.documents d where d.id = did and d.user_id = auth.uid()) $$;

grant execute on function public.owns_project(uuid) to anon, authenticated, service_role;
grant execute on function public.owns_document(uuid) to anon, authenticated, service_role;

-- Row Level Security: every user sees and changes ONLY their own rows.
alter table projects enable row level security;
drop policy if exists "own rows" on projects;
create policy "own rows" on projects for all using (user_id = auth.uid()) with check (user_id = auth.uid());
do $$ declare t text; begin
  foreach t in array array['episodes','documents','characters','scenes','dialogues','notes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own rows" on %I', t);
    execute format('create policy "own rows" on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.owns_project(project_id))', t);
  end loop;
end $$;
alter table ideas enable row level security;
drop policy if exists "own rows" on ideas;
create policy "own rows" on ideas for all using (user_id = auth.uid()) with check (user_id = auth.uid() and (project_id is null or public.owns_project(project_id)));

-- Public bucket for cover images / avatars (images only, 5 MB). Private writing files live in the 'project-files' bucket (migration 04).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "read covers" on storage.objects;
create policy "read covers" on storage.objects for select using (bucket_id = 'covers');
drop policy if exists "upload own covers" on storage.objects;
create policy "upload own covers" on storage.objects for insert to authenticated with check (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "delete own covers" on storage.objects;
create policy "delete own covers" on storage.objects for delete to authenticated using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);

-- ======================= 20261124000002_ai_usage.sql =======================
-- Cliffhanger AI: usage limits. Run once in the Supabase SQL Editor (after schema.sql).
-- Generated content is NOT stored here; results are saved only when the user clicks Save (existing tables).
create table if not exists ai_usage(
  user_id uuid not null references auth.users on delete cascade,
  day date not null default ((now() at time zone 'utc')::date),
  requests int not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  primary key (user_id, day));
alter table ai_usage enable row level security;
drop policy if exists "read own usage" on ai_usage;
create policy "read own usage" on ai_usage for select using (user_id = auth.uid());
-- No insert/update/delete policies: only the Edge Function (service role) can write usage.

create or replace function ai_bump_usage(p_user uuid, p_req_limit int, p_tok_limit bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r ai_usage; d date := (now() at time zone 'utc')::date;
begin
  insert into ai_usage(user_id, day) values (p_user, d) on conflict (user_id, day) do nothing;
  select * into r from ai_usage where user_id = p_user and day = d for update;
  if r.requests >= p_req_limit or (r.input_tokens + r.output_tokens) >= p_tok_limit then
    return jsonb_build_object('allowed', false, 'requests', r.requests, 'tokens', r.input_tokens + r.output_tokens);
  end if;
  update ai_usage set requests = requests + 1 where user_id = p_user and day = d;
  return jsonb_build_object('allowed', true, 'requests', r.requests + 1, 'tokens', r.input_tokens + r.output_tokens);
end $$;

create or replace function ai_add_tokens(p_user uuid, p_in int, p_out int) returns void
language sql security definer set search_path = public as $$
  update ai_usage set input_tokens = input_tokens + greatest(p_in,0), output_tokens = output_tokens + greatest(p_out,0)
  where user_id = p_user and day = (now() at time zone 'utc')::date;
$$;

revoke all on function ai_bump_usage(uuid,int,bigint) from public, anon, authenticated;
revoke all on function ai_add_tokens(uuid,int,int) from public, anon, authenticated;
grant execute on function ai_bump_usage(uuid,int,bigint) to service_role;
grant execute on function ai_add_tokens(uuid,int,int) to service_role;

-- ======================= 20261124000003_writing_studio.sql =======================
-- Cliffhanger 03: AI Writing Studio tables (preferences, version history, correction history). Idempotent.

-- 1) Writing preferences (one row per user)
create table if not exists writing_prefs(
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  language text not null default 'auto',          -- auto | english | hindi | hinglish
  auto_check boolean not null default true,        -- instant local checks
  ai_check boolean not null default true,          -- AI deep check of changed paragraphs
  autocomplete boolean not null default false,     -- automatic sentence suggestions (off = only on request)
  voice_lang text not null default 'english',      -- english | hindi | hinglish
  voice_commands boolean not null default true,
  native_spell boolean not null default false,     -- browser's own spellcheck underlines
  updated_at timestamptz not null default now());

-- 2) Document version history (snapshots; restore any time)
create table if not exists document_versions(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  document_id uuid not null references documents on delete cascade,
  title text, content text, word_count int default 0, reason text,
  created_at timestamptz not null default now());
create index if not exists document_versions_doc_idx on document_versions(document_id, created_at desc);

-- 3) Correction history (only corrections the user ACCEPTED; no AI output is stored otherwise)
create table if not exists correction_history(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  document_id uuid references documents on delete set null,
  kind text, original text, replacement text, action text, lang text,
  created_at timestamptz not null default now());
create index if not exists correction_history_doc_idx on correction_history(document_id, created_at desc);

alter table writing_prefs enable row level security;
drop policy if exists "own rows" on writing_prefs;
create policy "own rows" on writing_prefs for all using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table document_versions enable row level security;
drop policy if exists "own rows" on document_versions;
create policy "own rows" on document_versions for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.owns_document(document_id));
alter table correction_history enable row level security;
drop policy if exists "own rows" on correction_history;
create policy "own rows" on correction_history for all using (user_id = auth.uid()) with check (user_id = auth.uid() and (document_id is null or public.owns_document(document_id)));

-- 4) Separate daily allowance for light, frequent AI calls (live grammar checks, autocomplete, word suggestions)
alter table ai_usage add column if not exists light_requests int not null default 0;
create or replace function ai_bump_light(p_user uuid, p_limit int, p_tok_limit bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r ai_usage; d date := (now() at time zone 'utc')::date;
begin
  insert into ai_usage(user_id, day) values (p_user, d) on conflict (user_id, day) do nothing;
  select * into r from ai_usage where user_id = p_user and day = d for update;
  if r.light_requests >= p_limit or (r.input_tokens + r.output_tokens) >= p_tok_limit then
    return jsonb_build_object('allowed', false, 'requests', r.light_requests, 'tokens', r.input_tokens + r.output_tokens);
  end if;
  update ai_usage set light_requests = light_requests + 1 where user_id = p_user and day = d;
  return jsonb_build_object('allowed', true, 'requests', r.light_requests + 1, 'tokens', r.input_tokens + r.output_tokens);
end $$;
revoke all on function ai_bump_light(uuid,int,bigint) from public, anon, authenticated;
grant execute on function ai_bump_light(uuid,int,bigint) to service_role;

-- ======================= 20261124000004_profiles_files_settings.sql =======================
-- Cliffhanger 04: user profiles, private file storage, project settings, story outlines, document type. Idempotent.

-- 1) Profiles (one row per user, created automatically at signup)
create table if not exists profiles(
 id uuid primary key references auth.users on delete cascade,
 display_name text, role text, bio text, avatar_url text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
alter table profiles enable row level security;
drop policy if exists "profiles select own" on profiles;
create policy "profiles select own" on profiles for select using (id = auth.uid());
drop policy if exists "profiles insert own" on profiles;
create policy "profiles insert own" on profiles for insert with check (id = auth.uid());
drop policy if exists "profiles update own" on profiles;
create policy "profiles update own" on profiles for update using (id = auth.uid()) with check (id = auth.uid());
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name) values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
-- backfill users that signed up before this migration (keeps any name/bio/photo they saved in their account)
insert into public.profiles (id, display_name, role, bio, avatar_url)
select u.id, coalesce(u.raw_user_meta_data->>'display_name', split_part(u.email, '@', 1)), u.raw_user_meta_data->>'role', u.raw_user_meta_data->>'bio', u.raw_user_meta_data->>'avatar_url'
from auth.users u on conflict (id) do nothing;

-- 2) Document metadata
alter table documents add column if not exists doc_type text not null default 'story';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'documents_doc_type_check') then
    alter table documents add constraint documents_doc_type_check check (doc_type in ('story','screenplay','notes','other'));
  end if;
end $$;

-- 3) Project settings (one row per project)
create table if not exists project_settings(
 project_id uuid primary key references projects on delete cascade,
 user_id uuid not null default auth.uid() references auth.users on delete cascade,
 default_doc_type text not null default 'story', language text not null default 'auto', target_words int,
 settings jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table project_settings enable row level security;
drop policy if exists "own rows" on project_settings;
create policy "own rows" on project_settings for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.owns_project(project_id));

-- 4) Story outlines (ordered beats per project)
create table if not exists story_outlines(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null references projects on delete cascade, position int not null default 0,
 act text, title text not null, note text, scene_id uuid references scenes on delete set null, created_at timestamptz not null default now());
create index if not exists story_outlines_project_idx on story_outlines(project_id, position);
alter table story_outlines enable row level security;
drop policy if exists "own rows" on story_outlines;
create policy "own rows" on story_outlines for all using (user_id = auth.uid()) with check (user_id = auth.uid() and public.owns_project(project_id));

-- 5) File metadata (the files themselves live in Storage, never inside database rows)
create table if not exists project_files(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null references projects on delete cascade, document_id uuid references documents on delete set null,
 name text not null, path text not null unique, size bigint not null default 0, mime text, created_at timestamptz not null default now());
create index if not exists project_files_project_idx on project_files(project_id, created_at desc);
alter table project_files enable row level security;
drop policy if exists "own rows" on project_files;
create policy "own rows" on project_files for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.owns_project(project_id) and (document_id is null or public.owns_document(document_id)));

-- 6) Private storage bucket for writing files (25 MB each). Path convention: <user id>/<project id>/<uuid>-<file name>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-files', 'project-files', false, 26214400, array[
  'application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword','text/plain','text/markdown',
  'application/rtf','text/rtf','application/vnd.oasis.opendocument.text','application/xml','text/xml','image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Upload/replace is allowed only into your own folder AND your own project; read/delete need only your own folder (so cleanup always works).
create or replace function public.storage_path_ok(p text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare parts text[];
begin
  parts := storage.foldername(p);
  if parts[1] is distinct from auth.uid()::text then return false; end if;
  if parts[2] is null or parts[2] !~ '^[0-9a-fA-F-]{36}$' then return false; end if;
  return public.owns_project(parts[2]::uuid);
end $$;
drop policy if exists "project files read own" on storage.objects;
create policy "project files read own" on storage.objects for select to authenticated using (bucket_id = 'project-files' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "project files insert own" on storage.objects;
create policy "project files insert own" on storage.objects for insert to authenticated with check (bucket_id = 'project-files' and public.storage_path_ok(name));
drop policy if exists "project files update own" on storage.objects;
create policy "project files update own" on storage.objects for update to authenticated using (bucket_id = 'project-files' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'project-files' and public.storage_path_ok(name));
drop policy if exists "project files delete own" on storage.objects;
create policy "project files delete own" on storage.objects for delete to authenticated using (bucket_id = 'project-files' and (storage.foldername(name))[1] = auth.uid()::text);


grant execute on function public.storage_path_ok(text) to authenticated, service_role;

-- The Data API roles must be allowed to touch these tables. Row Level Security still
-- hides every row that does not belong to the signed-in user (anon has no auth.uid()).
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- ---- Tell the API (PostgREST) to reload its schema cache so the new tables are visible immediately ----
notify pgrst, 'reload schema';

-- ---- Verification: you should see 16 rows, every one with rls_enabled = true ----
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by 1;
