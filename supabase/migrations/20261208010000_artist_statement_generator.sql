-- Artist Statement Generator (free + Pro). See the build spec, section 6.
-- Reuses existing tables for the vault (vault_docs), inventory (artworks) and
-- opportunities; adds the tables below and a pronouns field on profiles.

-- Pronouns aren't stored anywhere yet; add once, on the artist profile.
alter table public.profiles add column if not exists pronouns text;

-- ---- Free version leads (server/service-role only; no client access) ----
create table if not exists public.statement_leads (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  unlocked_at       timestamptz,
  email             text,                       -- null until unlocked
  name              text,
  pronouns          text,
  medium            text,
  stage             text,
  "use"             text,
  answers           jsonb,                      -- {what, how, why, takeaway}
  first_person      text,
  third_person      text,
  marketing_consent boolean not null default false,
  consent_at        timestamptz,
  view_token        text unique,                -- for /statement/[token]
  ip_hash           text,                       -- hashed, for rate limiting
  mailchimp_synced  boolean not null default false
);
alter table public.statement_leads enable row level security;
-- Intentionally no policies: only the service role (edge functions) may touch it.

-- ---- Pro "Your Voice" answers (one row per user; owner read/write) ----
create table if not exists public.artist_voice (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  what         text,
  how          text,
  why          text,
  takeaway     text,
  voice_sample text,
  avoid_words  text,
  updated_at   timestamptz not null default now()
);
alter table public.artist_voice enable row level security;
drop policy if exists "artist_voice owner all" on public.artist_voice;
create policy "artist_voice owner all" on public.artist_voice
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---- Pro saved statements / version history (owner read/write) ----
create table if not exists public.artist_statements (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  created_at          timestamptz not null default now(),
  mode                text,                     -- opportunity | series | refresh
  length              text,                     -- one_liner | 50 | 150 | 300
  label               text,
  opportunity_id      text,                     -- links to the opportunity tracker row
  inputs              jsonb,                    -- everything sent to the prompt
  first_person        text,
  third_person        text,
  bio                 text,
  parent_id           uuid references public.artist_statements(id) on delete set null,
  review_requested_at timestamptz
);
alter table public.artist_statements enable row level security;
drop policy if exists "artist_statements owner all" on public.artist_statements;
create policy "artist_statements owner all" on public.artist_statements
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index if not exists artist_statements_user_idx on public.artist_statements (user_id, created_at desc);

-- ---- Rate limiting (server/service-role only) ----
create table if not exists public.statement_usage (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  key        text not null,                     -- ip_hash | email | user_id
  kind       text not null                      -- free | pro
);
alter table public.statement_usage enable row level security;
-- No policies: service role only.
create index if not exists statement_usage_key_idx on public.statement_usage (key, created_at desc);
