-- Enlace para compartir "Precios que sigo". Una fila = enlace prendido; borrarla lo apaga.
create table public.panel_shared_lists (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table public.panel_shared_lists enable row level security;
revoke all on public.panel_shared_lists from anon, authenticated;
-- El token lo pone siempre la base: nadie puede elegir uno adivinable.
grant select, delete, insert (user_id) on public.panel_shared_lists to authenticated;

create policy "ver mi enlace" on public.panel_shared_lists for select to authenticated using ((select auth.uid()) = user_id);
create policy "crear mi enlace" on public.panel_shared_lists for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "apagar mi enlace" on public.panel_shared_lists for delete to authenticated using ((select auth.uid()) = user_id);

-- Única puerta para quien no es el dueño: con el token exacto, y solo estos campos.
-- Quedan afuera precio objetivo, promos con tarjeta (dicen sus bancos), avisos e identificadores.
-- null = no existe o está apagado.
create function public.lista_compartida(k uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_agg(p.fila order by p.agregado desc)
    from (
      select w.item ->> 'addedAt' as agregado, jsonb_build_object(
        'name', w.item -> 'name',
        'query', w.item -> 'query',
        'shop', coalesce(m.d -> 'shop', w.item -> 'shop'),
        'price', coalesce(m.d -> 'price', w.item -> 'price'),
        'url', coalesce(m.d -> 'url', w.item -> 'url'),
        'img', w.item -> 'img',
        'lowest', w.item #> '{latest,lowestPrice}',
        'missing', coalesce(w.item #> '{latest,missing}', 'false'),
        'checkedAt', w.item #> '{latest,checkedAt}',
        'offers', (
          select coalesce(jsonb_agg(jsonb_build_object('name', o.d -> 'name', 'shop', o.d -> 'shop', 'price', o.d -> 'price', 'url', o.d -> 'url') order by o.n), '[]')
          from jsonb_array_elements(case jsonb_typeof(w.item #> '{latest,offers}') when 'array' then w.item #> '{latest,offers}' else '[]' end) with ordinality o (d, n)
          where o.n <= 4)
      ) as fila
      from public.panel_product_wishlist w
      cross join lateral (select nullif(w.item #> '{latest,matched}', 'null') as d) m
      where w.user_id = s.user_id
      order by agregado desc
      limit 200
    ) p
  ), '[]')
  from public.panel_shared_lists s
  where s.token = k
$$;
revoke all on function public.lista_compartida(uuid) from public;
grant execute on function public.lista_compartida(uuid) to anon, authenticated;
