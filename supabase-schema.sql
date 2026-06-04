create table if not exists public.rice_app_state (
  id text primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.rice_app_state enable row level security;

drop policy if exists "Allow public read rice app state" on public.rice_app_state;
create policy "Allow public read rice app state"
on public.rice_app_state
for select
to anon, authenticated
using (true);

drop policy if exists "Allow public insert rice app state" on public.rice_app_state;
create policy "Allow public insert rice app state"
on public.rice_app_state
for insert
to anon, authenticated
with check (true);

drop policy if exists "Allow public update rice app state" on public.rice_app_state;
create policy "Allow public update rice app state"
on public.rice_app_state
for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Allow public delete rice app state" on public.rice_app_state;
create policy "Allow public delete rice app state"
on public.rice_app_state
for delete
to anon, authenticated
using (true);
