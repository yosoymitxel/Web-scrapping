#!/bin/sh
# Permisos del enlace de la lista, en una base local descartable (Postgres 16+). Uso: PGURL=postgres://... sh supabase/tests/lista-compartida.sh
set -eu
cd "$(dirname "$0")/../.."
psql "$PGURL" -v ON_ERROR_STOP=1 -q <<'SQL'
create role anon nologin; create role authenticated nologin;
create schema auth; create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
create table public.panel_product_wishlist (user_id uuid default auth.uid(), item_id text, item jsonb, updated_at timestamptz default now(), primary key (user_id, item_id));
alter table public.panel_product_wishlist enable row level security;
create policy propio on public.panel_product_wishlist for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
alter default privileges in schema public grant all on tables to anon, authenticated;
grant all on public.panel_product_wishlist to anon, authenticated;
SQL
psql "$PGURL" -v ON_ERROR_STOP=1 -q -f supabase/migrations/20261227150000_lista_compartida.sql
psql "$PGURL" -v ON_ERROR_STOP=1 -q <<'SQL'
\set a '''aaaaaaaa-0000-4000-8000-000000000001'''
\set b '''bbbbbbbb-0000-4000-8000-000000000002'''
insert into auth.users values (:a), (:b);
insert into panel_product_wishlist (user_id, item_id, item) values
 (:a, '1', '{"id":"1","name":"Taladro A","shop":"Nissei","price":300,"query":"taladro","targetPrice":200,"cardNotified":["x"],"addedAt":"2026-12-01","latest":{"checkedAt":"2026-12-27","lowestPrice":250,"matched":{"shop":"Nissei","price":280,"url":"https://t.py/a","img":""},"cardDeals":[{"bankShort":"BancoSecreto"}],"offers":[{"name":"o1","shop":"s1","price":1},{"name":"o2","shop":"s2","price":2},{"name":"o3","shop":"s3","price":3},{"name":"o4","shop":"s4","price":4},{"name":"o5","shop":"s5","price":5}]}}'),
 (:a, '2', '{"name":"Sin revisar","shop":"Tupi","price":50,"addedAt":"2026-12-02","latest":{"matched":null,"offers":null}}'),
 (:b, '1', '{"name":"De B","shop":"X","price":9}');
create function pg_temp.falla(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when insufficient_privilege then return true; end $$;
create function pg_temp.ok(que text, v boolean) returns void language plpgsql as $$ begin if v is not true then raise exception 'FALLA: %', que; end if; raise notice 'bien: %', que; end $$;

set role authenticated; select set_config('request.jwt.claim.sub', :a, false) \g /dev/null
insert into panel_shared_lists (user_id) values (:a) returning token as ta \gset
select pg_temp.ok('no puede elegir su token', pg_temp.falla($q$insert into panel_shared_lists (user_id, token) values (auth.uid(), gen_random_uuid())$q$)) \g /dev/null
select pg_temp.ok('no puede crear uno a nombre de otro', pg_temp.falla($q$insert into panel_shared_lists (user_id) values ('bbbbbbbb-0000-4000-8000-000000000002')$q$)) \g /dev/null
select pg_temp.ok('no puede cambiar el token a mano', pg_temp.falla($q$update panel_shared_lists set token = gen_random_uuid()$q$)) \g /dev/null
select set_config('request.jwt.claim.sub', :b, false) \g /dev/null
select pg_temp.ok('otra cuenta no ve el enlace', (select count(*) = 0 from panel_shared_lists)) \g /dev/null
delete from panel_shared_lists;

set role anon; select set_config('request.jwt.claim.sub', '', false) \g /dev/null
select pg_temp.ok('sin cuenta no se listan enlaces', pg_temp.falla('select * from panel_shared_lists')) \g /dev/null
select pg_temp.ok('sin cuenta no se leen listas directo', (select count(*) = 0 from panel_product_wishlist)) \g /dev/null
select pg_temp.ok('con el token se ve la lista (y otra cuenta no pudo apagarla)', jsonb_array_length(lista_compartida(:'ta')) = 2) \g /dev/null
select pg_temp.ok('orden: lo último agregado primero', lista_compartida(:'ta') -> 0 ->> 'name' = 'Sin revisar') \g /dev/null
select pg_temp.ok('precio actual, no el guardado', lista_compartida(:'ta') -> 1 ->> 'price' = '280') \g /dev/null
select pg_temp.ok('sin revisar usa el precio guardado', lista_compartida(:'ta') -> 0 ->> 'price' = '50') \g /dev/null
select pg_temp.ok('hasta 4 ofertas', jsonb_array_length(lista_compartida(:'ta') -> 1 -> 'offers') = 4) \g /dev/null
select pg_temp.ok('no salen bancos, objetivo, avisos ni otra lista', lista_compartida(:'ta')::text !~ 'BancoSecreto|target|cardNotified|De B|aaaaaaaa') \g /dev/null
select pg_temp.ok('token inventado: nada', lista_compartida(gen_random_uuid()) is null and lista_compartida(null) is null) \g /dev/null

set role authenticated; select set_config('request.jwt.claim.sub', :a, false) \g /dev/null
delete from panel_shared_lists;
set role anon;
select pg_temp.ok('apagado: nada', lista_compartida(:'ta') is null) \g /dev/null
SQL
echo "Todo bien"
