-- QR Menu: database setup for ONE restaurant.
--
-- How to use (in the restaurant's own Supabase project):
--   1. Supabase -> SQL Editor -> New query
--   2. Paste this whole file and click Run
--   3. Run the last line of this file (qm_setup) with the restaurant's name and two PINs
--   4. Supabase -> Project Settings -> API: copy the Project URL and the publishable (or anon) key into js/config.js
--
-- Running this file again is safe: it keeps the data and updates the functions.
--
-- Security: every table is locked (Row Level Security on, no direct access from the website).
-- The website can only call the functions below:
--   * guests (no login): read the menu, place an order (prices always come from the database),
--     read their own orders by their secret id, call a waiter, give feedback for their order
--   * staff screens need a PIN. Each PIN is a login: owner (everything), manager (orders, bills,
--     stock, staff, expenses), cashier (tables and bills), kitchen (kitchen and waiter pages).
--     After 10 wrong PINs in 15 minutes, PIN sign-in is paused for 15 minutes.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tables
create table if not exists public.qm_settings (
  id int primary key default 1 check (id = 1),
  name text not null default 'My Restaurant' check (char_length(name) between 1 and 80),
  tagline text not null default '' check (char_length(tagline) <= 80),
  logo text not null default '' check (char_length(logo) <= 400000),
  color text not null default '#b3261e' check (color ~ '^#[0-9a-fA-F]{6}$'),
  currency text not null default '₹' check (char_length(currency) <= 4),
  address text not null default '' check (char_length(address) <= 160),
  phone text not null default '' check (char_length(phone) <= 30),
  gstin text not null default '' check (char_length(gstin) <= 15),
  fssai text not null default '' check (char_length(fssai) <= 20),
  gst_rate numeric(5,2) not null default 5 check (gst_rate between 0 and 28),
  upi_id text not null default '' check (char_length(upi_id) <= 60),
  upi_name text not null default '' check (char_length(upi_name) <= 60),
  bill_footer text not null default 'Thank you! Visit again.' check (char_length(bill_footer) <= 120),
  tables int not null default 10 check (tables between 1 and 200),
  tz text not null default 'Asia/Kolkata',
  kitchen_pin_hash text not null,
  admin_pin_hash text not null,
  bill_counter int not null default 0,
  settings_version int not null default 1,
  menu_version int not null default 1
);

create table if not exists public.qm_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  category text not null default 'Menu' check (char_length(category) between 1 and 40),
  price numeric(10,2) not null check (price >= 0),
  veg boolean not null default true,
  bestseller boolean not null default false,
  available boolean not null default true,
  prep int not null default 10 check (prep between 1 and 120),
  emoji text not null default '' check (char_length(emoji) <= 8),
  photo text not null default '' check (char_length(photo) <= 400000),
  sort int not null default 0
);

create table if not exists public.qm_orders (
  id uuid primary key default gen_random_uuid(),
  number int not null,
  table_no text not null check (char_length(table_no) between 1 and 12),
  name text not null default '' check (char_length(name) <= 40),
  note text not null default '' check (char_length(note) <= 300),
  items jsonb not null,
  subtotal numeric(10,2) not null,
  status text not null default 'placed' check (status in ('placed','preparing','ready','served','rejected')),
  prep_minutes int,
  eta timestamptz,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz,
  bill_id uuid
);
create index if not exists qm_orders_created on public.qm_orders (created_at desc);
create index if not exists qm_orders_table_open on public.qm_orders (table_no) where bill_id is null;

create table if not exists public.qm_bills (
  id uuid primary key default gen_random_uuid(),
  number int not null,
  table_no text not null,
  order_ids jsonb not null,
  lines jsonb not null,
  subtotal numeric(10,2) not null,
  discount numeric(10,2) not null default 0,
  taxable numeric(10,2) not null,
  gst_rate numeric(5,2) not null,
  cgst numeric(10,2) not null,
  sgst numeric(10,2) not null,
  round_off numeric(10,2) not null,
  total numeric(10,2) not null,
  customer text not null default '' check (char_length(customer) <= 60),
  status text not null default 'unpaid' check (status in ('unpaid','paid','cancelled')),
  method text not null default '',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists qm_bills_created on public.qm_bills (created_at desc);

create table if not exists public.qm_feedback (
  id uuid primary key default gen_random_uuid(),
  order_id uuid unique references public.qm_orders(id) on delete set null,
  table_no text not null default '',
  food int not null check (food between 1 and 5),
  service int not null check (service between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists qm_feedback_created on public.qm_feedback (created_at desc);

create table if not exists public.qm_calls (
  id uuid primary key default gen_random_uuid(),
  table_no text not null check (char_length(table_no) between 1 and 12),
  type text not null check (type in ('waiter','water','bill')),
  created_at timestamptz not null default now(),
  done boolean not null default false
);

create table if not exists public.qm_pin_fails (at timestamptz not null default now());

-- columns added in later versions (safe to run again)
alter table public.qm_settings add column if not exists manager_pin_hash text not null default '';
alter table public.qm_settings add column if not exists cashier_pin_hash text not null default '';
alter table public.qm_items add column if not exists recipe jsonb not null default '[]'::jsonb;
-- orders that existed before stock tracking count as already taken from stock
alter table public.qm_orders add column if not exists stock_done boolean not null default true;
alter table public.qm_orders alter column stock_done set default false;

create table if not exists public.qm_stock (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  unit text not null default 'pcs' check (char_length(unit) between 1 and 10),
  qty numeric(12,3) not null default 0,
  low_at numeric(12,3) not null default 0 check (low_at >= 0),
  full_at numeric(12,3) not null default 0 check (full_at >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.qm_stock_log (
  id uuid primary key default gen_random_uuid(),
  stock_id uuid not null references public.qm_stock(id) on delete cascade,
  change numeric(12,3) not null,
  qty_after numeric(12,3) not null,
  kind text not null check (kind in ('buy','use','count','sale','new')),
  note text not null default '' check (char_length(note) <= 120),
  at timestamptz not null default now()
);
create index if not exists qm_stock_log_at on public.qm_stock_log (at desc);

create table if not exists public.qm_expenses (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  title text not null check (char_length(title) between 1 and 80),
  category text not null default 'Other' check (char_length(category) between 1 and 30),
  amount numeric(10,2) not null check (amount >= 0),
  created_at timestamptz not null default now()
);
create index if not exists qm_expenses_day on public.qm_expenses (day desc);

create table if not exists public.qm_staff (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  role text not null default '' check (char_length(role) <= 30),
  shift text not null default '' check (char_length(shift) <= 30),
  phone text not null default '' check (char_length(phone) <= 20),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.qm_attendance (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.qm_staff(id) on delete cascade,
  day date not null,
  status text not null check (status in ('present','half','absent','leave')),
  at timestamptz not null default now(),
  unique (staff_id, day)
);
create index if not exists qm_attendance_day on public.qm_attendance (day desc);

alter table public.qm_settings enable row level security;
alter table public.qm_items enable row level security;
alter table public.qm_orders enable row level security;
alter table public.qm_bills enable row level security;
alter table public.qm_feedback enable row level security;
alter table public.qm_calls enable row level security;
alter table public.qm_pin_fails enable row level security;
alter table public.qm_expenses enable row level security;
alter table public.qm_staff enable row level security;
alter table public.qm_attendance enable row level security;
alter table public.qm_stock enable row level security;
alter table public.qm_stock_log enable row level security;
revoke all on public.qm_stock, public.qm_stock_log from anon, authenticated;
revoke all on public.qm_settings, public.qm_items, public.qm_orders, public.qm_bills,
  public.qm_feedback, public.qm_calls, public.qm_pin_fails,
  public.qm_expenses, public.qm_staff, public.qm_attendance from anon, authenticated;

-- ---------------------------------------------------------------- helpers (not callable from the website)
-- Which login a PIN belongs to: 'owner', 'manager', 'cashier' or 'kitchen'; or '!wrong', '!locked', '!setup'.
-- A wrong PIN is recorded; after 10 in 15 minutes every PIN is refused for a while.
create or replace function public.qm_pin_who(p_pin text)
returns text language plpgsql security definer set search_path = '' as $$
declare s public.qm_settings; p text := coalesce(p_pin, '');
begin
  select * into s from public.qm_settings where id = 1;
  if not found then return '!setup'; end if;
  if (select count(*) from public.qm_pin_fails where at > now() - interval '15 minutes') >= 10 then return '!locked'; end if;
  if p <> '' then
    if s.admin_pin_hash = extensions.crypt(p, s.admin_pin_hash) then return 'owner'; end if;
    if s.manager_pin_hash <> '' and s.manager_pin_hash = extensions.crypt(p, s.manager_pin_hash) then return 'manager'; end if;
    if s.cashier_pin_hash <> '' and s.cashier_pin_hash = extensions.crypt(p, s.cashier_pin_hash) then return 'cashier'; end if;
    if s.kitchen_pin_hash = extensions.crypt(p, s.kitchen_pin_hash) then return 'kitchen'; end if;
  end if;
  insert into public.qm_pin_fails default values;
  delete from public.qm_pin_fails where at < now() - interval '1 day';
  return '!wrong';
end $$;

-- Does login w have permission p_need?  kitchen: any login · billing: owner, manager, cashier ·
-- manage: owner, manager · admin: owner only.
create or replace function public.qm_can(w text, p_need text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_need when 'kitchen' then w in ('owner','manager','cashier','kitchen')
                     when 'billing' then w in ('owner','manager','cashier')
                     when 'manage' then w in ('owner','manager')
                     else w = 'owner' end;
$$;

-- Returns null when the PIN may do p_role (kitchen, billing, manage or admin), otherwise an error message. It never raises an error,
-- so a wrong attempt stays recorded.
create or replace function public.qm_pin_error(p_role text, p_pin text)
returns text language plpgsql security definer set search_path = '' as $$
declare w text := public.qm_pin_who(p_pin);
begin
  if w = '!setup' then return 'The restaurant is not set up yet.'; end if;
  if w = '!locked' then return 'Too many wrong PINs. Please wait 15 minutes.'; end if;
  if w = '!wrong' then return 'Wrong PIN.'; end if;
  if public.qm_can(w, p_role) then return null; end if;
  return 'Your login cannot do this. Please ask the owner.';
end $$;

create or replace function public.qm_settings_json()
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(s) - 'kitchen_pin_hash' - 'admin_pin_hash' - 'manager_pin_hash' - 'cashier_pin_hash' - 'bill_counter' - 'id'
         || jsonb_build_object('now', now(), 'has_manager', s.manager_pin_hash <> '', 'has_cashier', s.cashier_pin_hash <> '')
  from public.qm_settings s where id = 1;
$$;

create or replace function public.qm_versions()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('sv', settings_version, 'mv', menu_version, 'now', now()) from public.qm_settings where id = 1;
$$;

-- ---------------------------------------------------------------- guest functions
create or replace function public.qm_public()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(public.qm_settings_json(), jsonb_build_object('error', 'not_setup'));
$$;

create or replace function public.qm_menu()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(i) - 'recipe' order by i.sort, i.name), '[]'::jsonb) from public.qm_items i;
$$;

create or replace function public.qm_place_order(p_table text, p_items jsonb, p_note text, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.qm_settings; it public.qm_items; e jsonb; q int; lines jsonb := '[]'::jsonb; sub numeric := 0; num int; o public.qm_orders;
begin
  select * into s from public.qm_settings where id = 1;
  if not found then return jsonb_build_object('error', 'The restaurant is not set up yet.'); end if;
  p_table := btrim(coalesce(p_table, ''));
  if p_table = '' or char_length(p_table) > 12 then return jsonb_build_object('error', 'Please enter your table number.'); end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then return jsonb_build_object('error', 'Your cart is empty.'); end if;
  if jsonb_array_length(p_items) > 50 then return jsonb_build_object('error', 'Too many different dishes in one order.'); end if;
  if (select count(*) from public.qm_orders where table_no = p_table and created_at > now() - interval '10 minutes') >= 8 then
    return jsonb_build_object('error', 'Too many orders from this table. Please ask a waiter.');
  end if;
  for e in select * from jsonb_array_elements(p_items) loop
    select * into it from public.qm_items where id = (e->>'id')::uuid;
    if not found or not it.available then
      return jsonb_build_object('error', coalesce(it.name, 'A dish') || ' has just sold out. Please remove it from your cart.');
    end if;
    q := greatest(1, least(50, coalesce((e->>'qty')::int, 1)));
    lines := lines || jsonb_build_object('id', it.id, 'name', it.name, 'price', it.price, 'qty', q, 'veg', it.veg, 'prep', it.prep);
    sub := sub + it.price * q;
  end loop;
  perform pg_advisory_xact_lock(hashtext('qm_order_number'));
  select coalesce(max(number), 0) + 1 into num from public.qm_orders
   where created_at >= (date_trunc('day', now() at time zone s.tz)) at time zone s.tz;
  insert into public.qm_orders (number, table_no, name, note, items, subtotal)
  values (num, p_table, left(coalesce(p_name, ''), 40), left(coalesce(p_note, ''), 300), lines, sub)
  returning * into o;
  return to_jsonb(o);
exception when invalid_text_representation then
  return jsonb_build_object('error', 'Your cart has a dish that no longer exists. Please refresh the menu.');
end $$;

-- A guest's phone remembers the ids of its own orders and asks only for those.
create or replace function public.qm_guest(p_ids jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ids uuid[] := '{}'; x text;
begin
  if jsonb_typeof(p_ids) = 'array' then
    for x in select * from jsonb_array_elements_text(p_ids) limit 30 loop
      begin ids := ids || x::uuid; exception when invalid_text_representation then null; end;
    end loop;
  end if;
  return public.qm_versions() || jsonb_build_object(
    'orders', coalesce((select jsonb_agg(to_jsonb(o)) from public.qm_orders o where o.id = any(ids)), '[]'::jsonb),
    'bills', coalesce((select jsonb_agg(to_jsonb(b)) from public.qm_bills b
                        where b.id in (select bill_id from public.qm_orders where id = any(ids))), '[]'::jsonb),
    'fb', coalesce((select jsonb_agg(order_id) from public.qm_feedback where order_id = any(ids)), '[]'::jsonb));
end $$;

create or replace function public.qm_call(p_table text, p_type text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  p_table := btrim(coalesce(p_table, ''));
  if p_table = '' or char_length(p_table) > 12 or p_type not in ('waiter','water','bill') then
    return jsonb_build_object('error', 'Please enter your table number.');
  end if;
  if (select count(*) from public.qm_calls where not done) >= 100 then return jsonb_build_object('error', 'Please ask a waiter.'); end if;
  if not exists (select 1 from public.qm_calls where table_no = p_table and type = p_type and not done) then
    insert into public.qm_calls (table_no, type) values (p_table, p_type);
  end if;
  delete from public.qm_calls where done and created_at < now() - interval '2 days';
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qm_add_feedback(p_order uuid, p_food int, p_service int, p_comment text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  select table_no into t from public.qm_orders where id = p_order;
  if not found then return jsonb_build_object('error', 'Order not found.'); end if;
  if coalesce(p_food, 0) not between 1 and 5 then return jsonb_build_object('error', 'Please choose a rating.'); end if;
  insert into public.qm_feedback (order_id, table_no, food, service, comment)
  values (p_order, t, p_food, case when coalesce(p_service, 0) between 1 and 5 then p_service else p_food end, left(btrim(coalesce(p_comment, '')), 500))
  on conflict (order_id) do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- kitchen functions (kitchen or admin PIN)
-- p_role: 'admin' (the admin page: owner, manager or cashier) or 'kitchen' (kitchen and waiter pages: any login).
create or replace function public.qm_check(p_role text, p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w text := public.qm_pin_who(p_pin);
begin
  if w = '!setup' then return jsonb_build_object('error', 'The restaurant is not set up yet.'); end if;
  if w = '!locked' then return jsonb_build_object('error', 'Too many wrong PINs. Please wait 15 minutes.'); end if;
  if w = '!wrong' then return jsonb_build_object('error', 'Wrong PIN.'); end if;
  if not public.qm_can(w, case when p_role = 'admin' then 'billing' else 'kitchen' end) then
    return jsonb_build_object('error', 'This is the kitchen PIN. Use it on the kitchen or waiter page.');
  end if;
  return jsonb_build_object('ok', true, 'role', w);
end $$;

create or replace function public.qm_kitchen(p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('kitchen', p_pin);
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  return public.qm_versions() || jsonb_build_object(
    'orders', coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at) from public.qm_orders o where o.created_at > now() - interval '18 hours'), '[]'::jsonb),
    'calls', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.qm_calls c where not c.done), '[]'::jsonb));
end $$;

-- Takes the ingredients of an order from stock once, using each dish's recipe (amount per plate).
create or replace function public.qm_take_stock(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.qm_orders; l jsonb; r jsonb; rec jsonb; amt numeric; st public.qm_stock;
begin
  select * into o from public.qm_orders where id = p_order for update;
  if not found or o.stock_done then return; end if;
  for l in select * from jsonb_array_elements(o.items) loop
    select recipe into rec from public.qm_items where id::text = l->>'id';
    if rec is null or jsonb_typeof(rec) <> 'array' then continue; end if;
    for r in select * from jsonb_array_elements(rec) loop
      begin
        amt := round((r->>'q')::numeric * (l->>'qty')::int, 3);
        update public.qm_stock set qty = qty - amt, updated_at = now() where id = (r->>'s')::uuid returning * into st;
        if found and amt <> 0 then
          insert into public.qm_stock_log (stock_id, change, qty_after, kind, note)
          values (st.id, -amt, st.qty, 'sale', left('Order #' || o.number || ' · ' || (l->>'qty') || ' × ' || (l->>'name'), 120));
        end if;
      exception when invalid_text_representation or numeric_value_out_of_range then null;
      end;
    end loop;
  end loop;
  update public.qm_orders set stock_done = true where id = p_order;
end $$;

create or replace function public.qm_update_order(p_pin text, p_id uuid, p_action text, p_minutes int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('kitchen', p_pin); o public.qm_orders; m int := greatest(1, least(180, coalesce(p_minutes, 5)));
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  select * into o from public.qm_orders where id = p_id for update;
  if not found then return jsonb_build_object('error', 'Order not found.'); end if;
  if p_action = 'accept' then
    if o.status <> 'placed' then return jsonb_build_object('error', 'This order was already accepted.'); end if;
    update public.qm_orders set status = 'preparing', accepted_at = now(), prep_minutes = m, eta = now() + make_interval(mins => m) where id = p_id returning * into o;
  elsif p_action = 'extend' then
    if o.status <> 'preparing' then return jsonb_build_object('error', 'Only orders being cooked can get more time.'); end if;
    update public.qm_orders set eta = greatest(coalesce(eta, now()), now()) + make_interval(mins => m), prep_minutes = coalesce(prep_minutes, 0) + m where id = p_id returning * into o;
  elsif p_action = 'ready' then
    update public.qm_orders set status = 'ready', ready_at = now(), accepted_at = coalesce(accepted_at, now()) where id = p_id returning * into o;
  elsif p_action = 'served' then
    update public.qm_orders set status = 'served', served_at = now(), ready_at = coalesce(ready_at, now()) where id = p_id returning * into o;
  elsif p_action = 'reject' then
    if o.status <> 'placed' then return jsonb_build_object('error', 'Only new orders can be rejected.'); end if;
    update public.qm_orders set status = 'rejected' where id = p_id returning * into o;
  elsif p_action = 'undo' then
    if o.status = 'served' then
      update public.qm_orders set status = 'ready', served_at = null where id = p_id returning * into o;
    elsif o.status = 'ready' then
      update public.qm_orders set status = 'preparing', ready_at = null,
        eta = case when eta is null or eta < now() then now() + interval '5 minutes' else eta end where id = p_id returning * into o;
    end if;
  else
    return jsonb_build_object('error', 'Unknown action.');
  end if;
  if not o.stock_done and o.status in ('preparing', 'ready', 'served') then
    perform public.qm_take_stock(o.id);
    select * into o from public.qm_orders where id = o.id;
  end if;
  return to_jsonb(o);
end $$;

create or replace function public.qm_done_call(p_pin text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('kitchen', p_pin);
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  update public.qm_calls set done = true where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- admin functions (admin PIN)
create or replace function public.qm_admin(p_pin text, p_since timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w text := public.qm_pin_who(p_pin); since timestamptz := greatest(coalesce(p_since, now()), now() - interval '40 days');
  tz text := coalesce((select tz from public.qm_settings where id = 1), 'Asia/Kolkata'); d0 date; mg boolean;
begin
  if w like '!%' or not public.qm_can(w, 'billing') then
    return jsonb_build_object('error', case w when '!locked' then 'Too many wrong PINs. Please wait 15 minutes.' when '!setup' then 'The restaurant is not set up yet.' else 'Wrong PIN.' end);
  end if;
  mg := public.qm_can(w, 'manage');
  d0 := (since at time zone tz)::date - 1;
  return public.qm_versions() || jsonb_build_object('role', w,
    'orders', coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at) from public.qm_orders o where o.created_at >= since), '[]'::jsonb),
    'bills', coalesce((select jsonb_agg(to_jsonb(b) order by b.created_at) from public.qm_bills b
                        where b.created_at >= since or b.paid_at >= since or b.status = 'unpaid'), '[]'::jsonb),
    'calls', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.qm_calls c where not c.done), '[]'::jsonb))
  || case when not mg then '{}'::jsonb else jsonb_build_object(
    'feedback', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at desc) from
                          (select * from public.qm_feedback where created_at >= since order by created_at desc limit 1000) f), '[]'::jsonb),
    'expenses', coalesce((select jsonb_agg(to_jsonb(e) order by e.day, e.created_at) from public.qm_expenses e where e.day >= d0 or e.created_at >= since), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.qm_staff x), '[]'::jsonb),
    'attendance', coalesce((select jsonb_agg(to_jsonb(a)) from public.qm_attendance a where a.day >= d0 or a.at >= since), '[]'::jsonb),
    'stock', coalesce((select jsonb_agg(to_jsonb(k) order by k.name) from public.qm_stock k), '[]'::jsonb),
    'stock_log', coalesce((select jsonb_agg(to_jsonb(g) order by g.at desc) from (select * from public.qm_stock_log order by at desc limit 80) g), '[]'::jsonb),
    'recipes', coalesce((select jsonb_object_agg(i.id, i.recipe) from public.qm_items i where i.recipe <> '[]'::jsonb), '{}'::jsonb)) end;
end $$;

-- True when two logins would end up with the same PIN (new PINs in d, the others unchanged).
create or replace function public.qm_pins_clash(d jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare s public.qm_settings; k text[] := array['adminPin','managerPin','cashierPin','kitchenPin']; h text[]; i int; j int; a text; b text;
begin
  select * into s from public.qm_settings where id = 1;
  h := array[s.admin_pin_hash, s.manager_pin_hash, s.cashier_pin_hash, s.kitchen_pin_hash];
  for i in 1..4 loop
    a := nullif(nullif(coalesce(d->>k[i], ''), ''), 'off');
    for j in 1..4 loop
      continue when i = j;
      b := coalesce(d->>k[j], '');
      if b = 'off' then continue; end if;
      if a is not null and b <> '' and a = b then return true; end if;
      if a is not null and b = '' and h[j] <> '' and h[j] = extensions.crypt(a, h[j]) then return true; end if;
    end loop;
  end loop;
  return false;
end $$;

create or replace function public.qm_save_settings(p_pin text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('admin', p_pin); d jsonb := coalesce(p_data, '{}'::jsonb);
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  if d ? 'kitchenPin' and coalesce(d->>'kitchenPin', '') <> '' and d->>'kitchenPin' !~ '^\d{4,8}$' then return jsonb_build_object('error', 'PINs must be 4 to 8 digits.'); end if;
  if d ? 'adminPin' and coalesce(d->>'adminPin', '') <> '' and d->>'adminPin' !~ '^\d{4,8}$' then return jsonb_build_object('error', 'PINs must be 4 to 8 digits.'); end if;
  if coalesce(d->>'managerPin', '') not in ('', 'off') and d->>'managerPin' !~ '^\d{4,8}$' then return jsonb_build_object('error', 'PINs must be 4 to 8 digits.'); end if;
  if coalesce(d->>'cashierPin', '') not in ('', 'off') and d->>'cashierPin' !~ '^\d{4,8}$' then return jsonb_build_object('error', 'PINs must be 4 to 8 digits.'); end if;
  if public.qm_pins_clash(d) then return jsonb_build_object('error', 'Every login needs a different PIN.'); end if;
  update public.qm_settings set
    name = coalesce(nullif(btrim(left(d->>'name', 80)), ''), name),
    tagline = coalesce(left(d->>'tagline', 80), tagline),
    logo = coalesce(d->>'logo', logo),
    color = case when d->>'color' ~ '^#[0-9a-fA-F]{6}$' then d->>'color' else color end,
    currency = coalesce(nullif(left(d->>'currency', 4), ''), currency),
    address = coalesce(left(d->>'address', 160), address),
    phone = coalesce(left(d->>'phone', 30), phone),
    gstin = coalesce(upper(left(d->>'gstin', 15)), gstin),
    fssai = coalesce(left(d->>'fssai', 20), fssai),
    gst_rate = case when nullif(d->>'gstRate', '') is null then gst_rate else greatest(0, least(28, (d->>'gstRate')::numeric)) end,
    upi_id = coalesce(left(btrim(d->>'upiId'), 60), upi_id),
    upi_name = coalesce(left(d->>'upiName', 60), upi_name),
    bill_footer = coalesce(left(d->>'billFooter', 120), bill_footer),
    tables = case when nullif(d->>'tables', '') is null then tables else greatest(1, least(200, (d->>'tables')::int)) end,
    kitchen_pin_hash = case when coalesce(d->>'kitchenPin', '') <> '' then extensions.crypt(d->>'kitchenPin', extensions.gen_salt('bf')) else kitchen_pin_hash end,
    admin_pin_hash = case when coalesce(d->>'adminPin', '') <> '' then extensions.crypt(d->>'adminPin', extensions.gen_salt('bf')) else admin_pin_hash end,
    manager_pin_hash = case coalesce(d->>'managerPin', '') when '' then manager_pin_hash when 'off' then '' else extensions.crypt(d->>'managerPin', extensions.gen_salt('bf')) end,
    cashier_pin_hash = case coalesce(d->>'cashierPin', '') when '' then cashier_pin_hash when 'off' then '' else extensions.crypt(d->>'cashierPin', extensions.gen_salt('bf')) end,
    settings_version = settings_version + 1
  where id = 1;
  return public.qm_settings_json();
exception when invalid_text_representation then
  return jsonb_build_object('error', 'Please check the numbers you entered.');
end $$;

-- Keeps only valid recipe rows: [{"s": stock id, "q": amount per plate}], at most 20.
create or replace function public.qm_clean_recipe(r jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare out jsonb := '[]'::jsonb; e jsonb; q numeric;
begin
  if r is null or jsonb_typeof(r) <> 'array' then return out; end if;
  for e in select * from jsonb_array_elements(r) limit 20 loop
    begin
      q := round((e->>'q')::numeric, 3);
      if q > 0 and q < 100000 and exists (select 1 from public.qm_stock where id = (e->>'s')::uuid) then
        out := out || jsonb_build_object('s', e->>'s', 'q', q);
      end if;
    exception when others then null;
    end;
  end loop;
  return out;
end $$;

create or replace function public.qm_save_item(p_pin text, p_item jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('admin', p_pin); it public.qm_items; d jsonb := coalesce(p_item, '{}'::jsonb);
  nm text := btrim(left(coalesce(d->>'name', ''), 80)); pr numeric;
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  if nm = '' then return jsonb_build_object('error', 'Please give the dish a name.'); end if;
  pr := nullif(d->>'price', '')::numeric;
  if pr is null or pr < 0 then return jsonb_build_object('error', 'Please enter a price.'); end if;
  if char_length(coalesce(d->>'photo', '')) > 400000 then return jsonb_build_object('error', 'That photo is too large. Please choose a smaller one.'); end if;
  if nullif(d->>'id', '') is not null and exists (select 1 from public.qm_items where id = (d->>'id')::uuid) then
    update public.qm_items set name = nm, description = left(btrim(coalesce(d->>'description', '')), 300),
      category = coalesce(nullif(btrim(left(d->>'category', 40)), ''), 'Menu'), price = round(pr, 2),
      veg = coalesce((d->>'veg')::boolean, true), bestseller = coalesce((d->>'bestseller')::boolean, false),
      available = coalesce((d->>'available')::boolean, true), prep = greatest(1, least(120, coalesce(nullif(d->>'prep', '')::int, 10))),
      emoji = left(coalesce(d->>'emoji', ''), 8), photo = coalesce(d->>'photo', ''),
      recipe = case when d ? 'recipe' then public.qm_clean_recipe(d->'recipe') else recipe end
    where id = (d->>'id')::uuid returning * into it;
  else
    insert into public.qm_items (name, description, category, price, veg, bestseller, available, prep, emoji, photo, sort, recipe)
    values (nm, left(btrim(coalesce(d->>'description', '')), 300), coalesce(nullif(btrim(left(d->>'category', 40)), ''), 'Menu'), round(pr, 2),
            coalesce((d->>'veg')::boolean, true), coalesce((d->>'bestseller')::boolean, false), coalesce((d->>'available')::boolean, true),
            greatest(1, least(120, coalesce(nullif(d->>'prep', '')::int, 10))), left(coalesce(d->>'emoji', ''), 8), coalesce(d->>'photo', ''),
            coalesce((select max(sort) + 1 from public.qm_items), 0), public.qm_clean_recipe(d->'recipe'))
    returning * into it;
  end if;
  update public.qm_settings set menu_version = menu_version + 1 where id = 1;
  return to_jsonb(it);
exception when invalid_text_representation then
  return jsonb_build_object('error', 'Please check the price and cooking time.');
end $$;

create or replace function public.qm_set_available(p_pin text, p_id uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('manage', p_pin);
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  update public.qm_items set available = coalesce(p_on, true) where id = p_id;
  update public.qm_settings set menu_version = menu_version + 1 where id = 1;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qm_delete_item(p_pin text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('admin', p_pin);
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  delete from public.qm_items where id = p_id;
  update public.qm_settings set menu_version = menu_version + 1 where id = 1;
  return jsonb_build_object('ok', true);
end $$;

-- Swap a dish with its neighbour in the same category (p_dir: -1 up, 1 down).
create or replace function public.qm_move_item(p_pin text, p_id uuid, p_dir int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('admin', p_pin); a public.qm_items; b public.qm_items;
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  -- make every sort value unique first
  with r as (select id, row_number() over (order by sort, id::text) as rn from public.qm_items)
  update public.qm_items i set sort = r.rn from r where i.id = r.id and i.sort is distinct from r.rn;
  select * into a from public.qm_items where id = p_id;
  if not found then return jsonb_build_object('ok', true); end if;
  if p_dir < 0 then
    select * into b from public.qm_items where category = a.category and (sort, id::text) < (a.sort, a.id::text) order by sort desc, id::text desc limit 1;
  else
    select * into b from public.qm_items where category = a.category and (sort, id::text) > (a.sort, a.id::text) order by sort, id::text limit 1;
  end if;
  if b.id is null then return jsonb_build_object('ok', true); end if;
  update public.qm_items set sort = b.sort where id = a.id;
  update public.qm_items set sort = a.sort where id = b.id;
  update public.qm_settings set menu_version = menu_version + 1 where id = 1;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qm_create_bill(p_pin text, p_table text, p_discount numeric, p_customer text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('billing', p_pin); s public.qm_settings; o record; l jsonb; k text;
  agg jsonb := '{}'::jsonb; pos int := 0; ids jsonb := '[]'::jsonb; sub numeric := 0; disc numeric; taxable numeric; half numeric; exact numeric; total numeric;
  b public.qm_bills; n int;
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  select * into s from public.qm_settings where id = 1 for update;
  for o in select * from public.qm_orders where table_no = p_table and bill_id is null and status <> 'rejected' order by created_at for update loop
    ids := ids || to_jsonb(o.id);
    for l in select * from jsonb_array_elements(o.items) loop
      k := (l->>'name') || '|' || (l->>'price');
      if agg ? k then
        agg := jsonb_set(agg, array[k, 'qty'], to_jsonb((agg->k->>'qty')::int + (l->>'qty')::int));
      else
        pos := pos + 1;
        agg := agg || jsonb_build_object(k, jsonb_build_object('name', l->>'name', 'price', (l->>'price')::numeric, 'qty', (l->>'qty')::int, 'pos', pos));
      end if;
      sub := sub + (l->>'price')::numeric * (l->>'qty')::int;
    end loop;
  end loop;
  if jsonb_array_length(ids) = 0 then return jsonb_build_object('error', 'Table ' || coalesce(p_table, '') || ' has no orders to bill.'); end if;
  sub := round(sub, 2);
  disc := least(sub, greatest(0, round(coalesce(p_discount, 0), 2)));
  taxable := sub - disc;
  half := round(taxable * s.gst_rate / 200, 2);
  exact := taxable + half * 2;
  total := round(exact);
  n := s.bill_counter + 1;
  update public.qm_settings set bill_counter = n where id = 1;
  insert into public.qm_bills (number, table_no, order_ids, lines, subtotal, discount, taxable, gst_rate, cgst, sgst, round_off, total, customer)
  values (n, p_table, ids,
          (select coalesce(jsonb_agg(jsonb_build_object('name', v->>'name', 'price', (v->>'price')::numeric, 'qty', (v->>'qty')::int,
                    'amount', round((v->>'price')::numeric * (v->>'qty')::int, 2)) order by (v->>'pos')::int), '[]'::jsonb)
             from jsonb_each(agg) as e(key, v)),
          sub, disc, taxable, s.gst_rate, half, half, total - exact, total, left(btrim(coalesce(p_customer, '')), 60))
  returning * into b;
  update public.qm_orders set bill_id = b.id where id in (select (x #>> '{}')::uuid from jsonb_array_elements(ids) x);
  update public.qm_calls set done = true where table_no = p_table and type = 'bill';
  return to_jsonb(b);
end $$;

create or replace function public.qm_pay_bill(p_pin text, p_id uuid, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('billing', p_pin); b public.qm_bills;
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  if p_method not in ('UPI', 'Cash', 'Card') then return jsonb_build_object('error', 'Unknown payment method.'); end if;
  update public.qm_bills set status = 'paid', method = p_method, paid_at = now() where id = p_id and status = 'unpaid' returning * into b;
  if not found then return jsonb_build_object('error', 'This bill is already paid or cancelled.'); end if;
  return to_jsonb(b);
end $$;

create or replace function public.qm_cancel_bill(p_pin text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('manage', p_pin);
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  update public.qm_bills set status = 'cancelled' where id = p_id and status = 'unpaid';
  if not found then return jsonb_build_object('error', 'A paid bill cannot be cancelled.'); end if;
  update public.qm_orders set bill_id = null where bill_id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- expenses, staff, attendance (admin PIN)
create or replace function public.qm_save_expense(p_pin text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('manage', p_pin); d jsonb := coalesce(p_data, '{}'::jsonb); e public.qm_expenses;
  t text := btrim(left(coalesce(d->>'title', ''), 80)); a numeric; dy date;
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  if t = '' then return jsonb_build_object('error', 'Please write what the money was spent on.'); end if;
  a := nullif(d->>'amount', '')::numeric;
  if a is null or a < 0 or a > 99999999 then return jsonb_build_object('error', 'Please enter the amount.'); end if;
  dy := coalesce(nullif(d->>'day', '')::date, current_date);
  if nullif(d->>'id', '') is not null and exists (select 1 from public.qm_expenses where id = (d->>'id')::uuid) then
    update public.qm_expenses set title = t, amount = round(a, 2), day = dy,
      category = coalesce(nullif(btrim(left(d->>'category', 30)), ''), 'Other') where id = (d->>'id')::uuid returning * into e;
  else
    insert into public.qm_expenses (day, title, category, amount)
    values (dy, t, coalesce(nullif(btrim(left(d->>'category', 30)), ''), 'Other'), round(a, 2)) returning * into e;
  end if;
  return to_jsonb(e);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  return jsonb_build_object('error', 'Please check the date and amount.');
end $$;

create or replace function public.qm_delete_expense(p_pin text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('manage', p_pin);
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  delete from public.qm_expenses where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qm_save_staff(p_pin text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('manage', p_pin); d jsonb := coalesce(p_data, '{}'::jsonb); x public.qm_staff;
  nm text := btrim(left(coalesce(d->>'name', ''), 60));
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  if nm = '' then return jsonb_build_object('error', 'Please enter the name.'); end if;
  if nullif(d->>'id', '') is not null and exists (select 1 from public.qm_staff where id = (d->>'id')::uuid) then
    update public.qm_staff set name = nm, role = btrim(left(coalesce(d->>'role', ''), 30)), shift = btrim(left(coalesce(d->>'shift', ''), 30)),
      phone = btrim(left(coalesce(d->>'phone', ''), 20)), active = coalesce((d->>'active')::boolean, true)
    where id = (d->>'id')::uuid returning * into x;
  else
    if (select count(*) from public.qm_staff) >= 200 then return jsonb_build_object('error', 'Too many staff.'); end if;
    insert into public.qm_staff (name, role, shift, phone)
    values (nm, btrim(left(coalesce(d->>'role', ''), 30)), btrim(left(coalesce(d->>'shift', ''), 30)), btrim(left(coalesce(d->>'phone', ''), 20))) returning * into x;
  end if;
  return to_jsonb(x);
end $$;

-- p_status '' removes the mark for that day.
create or replace function public.qm_mark_attendance(p_pin text, p_staff uuid, p_day date, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('manage', p_pin); a public.qm_attendance;
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  if p_day is null or p_day > current_date + 1 then return jsonb_build_object('error', 'Attendance cannot be marked for a future day.'); end if;
  if coalesce(p_status, '') = '' then
    delete from public.qm_attendance where staff_id = p_staff and day = p_day;
    return jsonb_build_object('ok', true, 'removed', true);
  end if;
  if p_status not in ('present','half','absent','leave') then return jsonb_build_object('error', 'Unknown status.'); end if;
  if not exists (select 1 from public.qm_staff where id = p_staff) then return jsonb_build_object('error', 'Staff not found.'); end if;
  insert into public.qm_attendance (staff_id, day, status) values (p_staff, p_day, p_status)
  on conflict (staff_id, day) do update set status = excluded.status, at = now()
  returning * into a;
  return to_jsonb(a);
end $$;

-- ---------------------------------------------------------------- stock (owner or manager)
create or replace function public.qm_save_stock(p_pin text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('manage', p_pin); d jsonb := coalesce(p_data, '{}'::jsonb); k public.qm_stock;
  nm text := btrim(left(coalesce(d->>'name', ''), 60)); un text := coalesce(nullif(btrim(left(d->>'unit', 10)), ''), 'pcs');
  low numeric := greatest(0, coalesce(nullif(d->>'low_at', '')::numeric, 0)); q numeric := coalesce(nullif(d->>'qty', '')::numeric, 0);
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  if nm = '' then return jsonb_build_object('error', 'Please enter the name.'); end if;
  if nullif(d->>'id', '') is not null and exists (select 1 from public.qm_stock where id = (d->>'id')::uuid) then
    update public.qm_stock set name = nm, unit = un, low_at = round(low, 3) where id = (d->>'id')::uuid returning * into k;
  else
    if (select count(*) from public.qm_stock) >= 300 then return jsonb_build_object('error', 'Too many stock items.'); end if;
    insert into public.qm_stock (name, unit, qty, low_at, full_at) values (nm, un, round(q, 3), round(low, 3), greatest(round(q, 3), 0)) returning * into k;
    if q <> 0 then insert into public.qm_stock_log (stock_id, change, qty_after, kind, note) values (k.id, k.qty, k.qty, 'new', 'Opening stock'); end if;
  end if;
  return to_jsonb(k);
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('error', 'Please check the numbers.');
end $$;

-- p_kind: 'buy' (add), 'use' (used or wasted: take away), 'count' (set to the counted amount)
create or replace function public.qm_stock_move(p_pin text, p_id uuid, p_kind text, p_amount numeric, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('manage', p_pin); k public.qm_stock; ch numeric; a numeric := round(coalesce(p_amount, 0), 3);
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  if p_kind not in ('buy','use','count') or a < 0 or a > 9999999 then return jsonb_build_object('error', 'Please check the amount.'); end if;
  select * into k from public.qm_stock where id = p_id for update;
  if not found then return jsonb_build_object('error', 'Stock item not found.'); end if;
  ch := case p_kind when 'buy' then a when 'use' then -a else a - k.qty end;
  update public.qm_stock set qty = qty + ch, updated_at = now(),
    full_at = case when p_kind in ('buy','count') then greatest(qty + ch, case when p_kind = 'buy' then full_at else 0 end) else full_at end
  where id = p_id returning * into k;
  insert into public.qm_stock_log (stock_id, change, qty_after, kind, note) values (k.id, ch, k.qty, p_kind, left(btrim(coalesce(p_note, '')), 120));
  delete from public.qm_stock_log where at < now() - interval '120 days';
  return to_jsonb(k);
end $$;

create or replace function public.qm_delete_stock(p_pin text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare err text := public.qm_pin_error('manage', p_pin);
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  delete from public.qm_stock where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Everything for a report period (dates are the restaurant's local dates, both included).
create or replace function public.qm_range(p_pin text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare err text := public.qm_pin_error('admin', p_pin); tz text := coalesce((select tz from public.qm_settings where id = 1), 'Asia/Kolkata');
begin
  if err is not null then return jsonb_build_object('error', err); end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then return jsonb_build_object('error', 'Please choose up to 3 months.'); end if;
  return jsonb_build_object(
    'bills', coalesce((select jsonb_agg(to_jsonb(b) order by b.created_at) from public.qm_bills b
                       where (b.created_at at time zone tz)::date between p_from and p_to), '[]'::jsonb),
    'expenses', coalesce((select jsonb_agg(to_jsonb(e) order by e.day, e.created_at) from public.qm_expenses e where e.day between p_from and p_to), '[]'::jsonb),
    'attendance', coalesce((select jsonb_agg(to_jsonb(a)) from public.qm_attendance a where a.day between p_from and p_to), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.qm_staff x), '[]'::jsonb));
end $$;

-- First-time setup, run by you in the SQL Editor (the website cannot call it).
create or replace function public.qm_setup(p_name text, p_kitchen_pin text, p_admin_pin text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_kitchen_pin !~ '^\d{4,8}$' or p_admin_pin !~ '^\d{4,8}$' then raise exception 'PINs must be 4 to 8 digits'; end if;
  if p_kitchen_pin = p_admin_pin then raise exception 'Use different PINs for the kitchen and the admin'; end if;
  insert into public.qm_settings (id, name, kitchen_pin_hash, admin_pin_hash)
  values (1, p_name, extensions.crypt(p_kitchen_pin, extensions.gen_salt('bf')), extensions.crypt(p_admin_pin, extensions.gen_salt('bf')))
  on conflict (id) do update set name = excluded.name,
    kitchen_pin_hash = excluded.kitchen_pin_hash, admin_pin_hash = excluded.admin_pin_hash, settings_version = public.qm_settings.settings_version + 1;
  delete from public.qm_pin_fails;
  return 'Done. Open admin.html, sign in with the admin PIN and fill in Settings and the Menu.';
end $$;

-- ---------------------------------------------------------------- who may call what
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'qm\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('qm_public', 'qm_menu', 'qm_place_order', 'qm_guest', 'qm_call', 'qm_add_feedback', 'qm_check', 'qm_kitchen',
                     'qm_update_order', 'qm_done_call', 'qm_admin', 'qm_save_settings', 'qm_save_item', 'qm_set_available',
                     'qm_delete_item', 'qm_move_item', 'qm_create_bill', 'qm_pay_bill', 'qm_cancel_bill',
                     'qm_save_expense', 'qm_delete_expense', 'qm_save_staff', 'qm_mark_attendance', 'qm_range',
                     'qm_save_stock', 'qm_stock_move', 'qm_delete_stock') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- set up the restaurant
-- Change the name and the two PINs (4 to 8 digits, different from each other), then run just this line:
-- select public.qm_setup('Restaurant Name', '1111', '2222');
