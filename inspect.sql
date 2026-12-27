-- READ-ONLY. Run in the Supabase SQL Editor BEFORE the migrations to see what already exists. Changes nothing.
select 'table' as kind, table_name as name, null as detail from information_schema.tables where table_schema = 'public' order by 2;
select 'rls_enabled' as kind, c.relname as name, c.relrowsecurity::text as detail from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 2;
select 'policy' as kind, tablename as name, policyname || ' (' || cmd || ')' as detail from pg_policies where schemaname in ('public','storage') order by 2, 3;
select 'bucket' as kind, id as name, 'public=' || public::text as detail from storage.buckets;
select 'function' as kind, routine_name as name, null as detail from information_schema.routines where routine_schema = 'public' order by 2;
