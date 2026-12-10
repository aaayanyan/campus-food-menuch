-- =====================================================================
-- Campus Food Menu: order storage for Supabase (PostgreSQL)
-- Run this whole script once in: Supabase Dashboard > SQL Editor > New query.
-- It is safe to re-run.
-- =====================================================================

-- 1. Tables ------------------------------------------------------------

create table if not exists public.orders (
  id          uuid        primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  total       integer     not null check (total > 0),       -- whole pesos
  item_count  integer     not null check (item_count > 0)   -- total quantity of all items
);

create table if not exists public.order_items (
  id          bigint  generated always as identity primary key,
  order_id    uuid    not null references public.orders (id) on delete cascade,
  name        text    not null check (length(btrim(name)) > 0),
  unit_price  integer not null check (unit_price > 0),      -- whole pesos
  quantity    integer not null check (quantity between 1 and 99),
  unique (order_id, name)                                   -- a menu item appears once per order
);

create index if not exists order_items_order_id_idx on public.order_items (order_id);

-- 2. Atomic order creation ---------------------------------------------
-- One call = one transaction: the order row and all of its item rows are
-- saved together, or (if anything fails) not at all.
-- total and item_count are computed here from the items, never taken from the caller.

create or replace function public.create_order(p_items jsonb)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total integer;
  v_count integer;
  v_order public.orders;
begin
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'create_order: p_items must be a non-empty JSON array'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as i(name text, unit_price integer, quantity integer)
    where i.name is null or i.unit_price is null or i.quantity is null
  ) then
    raise exception 'create_order: every item needs name, unit_price and quantity'
      using errcode = '22023';
  end if;

  select sum(i.unit_price * i.quantity), sum(i.quantity)
    into v_total, v_count
  from jsonb_to_recordset(p_items) as i(name text, unit_price integer, quantity integer);

  insert into public.orders (total, item_count)
  values (v_total, v_count)
  returning * into v_order;

  insert into public.order_items (order_id, name, unit_price, quantity)
  select v_order.id, i.name, i.unit_price, i.quantity
  from jsonb_to_recordset(p_items) as i(name text, unit_price integer, quantity integer);

  return v_order;
end;
$$;

-- 3. Security ----------------------------------------------------------
-- Orders are written only by the server (Vercel API route) using the
-- service-role key. Browsers using the public anon key get no access at all.

alter table public.orders      enable row level security;
alter table public.order_items enable row level security;
-- No RLS policies are created on purpose: with RLS on and no policies, the
-- anon and authenticated roles can neither read nor write these tables.
-- (The service-role key bypasses RLS.)

revoke all on public.orders, public.order_items from anon, authenticated;
grant select, insert on public.orders, public.order_items to service_role;

revoke all on function public.create_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_order(jsonb) to service_role;

-- Ask the Supabase API to pick up the new function right away.
notify pgrst, 'reload schema';
