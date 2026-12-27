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
