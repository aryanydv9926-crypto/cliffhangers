-- Optional: import history for Story Import & Project Builder
-- Core import works WITHOUT this table (uses projects + project_files).
create table if not exists import_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid references projects on delete set null,
  file_name text,
  file_size bigint,
  mime text,
  source_chars int,
  status text default 'completed',
  report jsonb,
  created_at timestamptz default now()
);
create index if not exists import_history_user_idx on import_history (user_id, created_at desc);
alter table import_history enable row level security;
drop policy if exists "own rows" on import_history;
create policy "own rows" on import_history for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
grant select, insert, update, delete on import_history to authenticated, service_role;
notify pgrst, 'reload schema';
