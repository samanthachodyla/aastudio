-- Shopify integration: per-member OAuth connection (pull store orders into Allegory).
--
-- Mirrors the QuickBooks/Nylas pattern: the offline access token lives in a
-- server-only table (shopify_grants) the client can never read — RLS enabled
-- with NO policies, so only the service role (our serverless functions) touches
-- it. A non-secret record (shopify_connections) is readable by the owning member
-- to drive the "Connected to Shopify" UI in Settings.

create table if not exists public.shopify_grants (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  shop         text not null,          -- e.g. your-store.myshopify.com
  access_token text not null,          -- offline token (long-lived)
  scope        text,
  updated_at   timestamptz not null default now()
);
alter table public.shopify_grants enable row level security;
-- Intentionally no policies: clients get nothing; the service role bypasses RLS.

create table if not exists public.shopify_connections (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  shop         text,
  connected_at timestamptz not null default now()
);
alter table public.shopify_connections enable row level security;

drop policy if exists "shopify_connections owner select" on public.shopify_connections;
create policy "shopify_connections owner select"
  on public.shopify_connections for select
  using (auth.uid() = user_id);
