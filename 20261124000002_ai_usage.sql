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
