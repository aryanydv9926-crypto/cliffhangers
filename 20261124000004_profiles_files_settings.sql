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
notify pgrst, 'reload schema';
