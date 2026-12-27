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
