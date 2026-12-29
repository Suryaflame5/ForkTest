-- ForkTest (NovyraX) · Dedicated Supabase PostgreSQL Schema
-- CodePulse Hackathon 2026 · Round 2
--
-- Security model:
--   - Anonymous sessions without visible login: each session stores a SHA-256 hash
--     of a random 256-bit secret token issued by Next.js server routes.
--   - Row Level Security (RLS) is ENABLED on every table with NO unrestricted
--     public read/write policies.
--   - All reads/writes go through Next.js server-side API routes using the
--     server-only service role key after verifying the caller's session token.
--   - decision_history is strictly append-only via trigger.

create extension if not exists "pgcrypto";

-- 1. Analysis sessions
create table if not exists public.analysis_sessions (
  id text primary key,
  session_token_hash text not null check (length(session_token_hash) = 64),
  title text not null,
  mode text not null check (mode in ('live_ai', 'sample')),
  meta_json jsonb not null default '{}'::jsonb,
  brief_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_analysis_sessions_updated_at
  on public.analysis_sessions (updated_at desc);

-- 2. Original client requests (immutable evidence)
create table if not exists public.original_requests (
  id uuid primary key default gen_random_uuid(),
  session_id text not null unique references public.analysis_sessions(id) on delete cascade,
  raw_text text not null check (length(raw_text) between 1 and 12000),
  created_at timestamptz not null default now()
);

create or replace function public.prevent_original_request_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'original_requests rows are immutable evidence and cannot be modified';
end;
$$;

drop trigger if exists trg_immutable_original_requests on public.original_requests;
create trigger trg_immutable_original_requests
  before update on public.original_requests
  for each row execute function public.prevent_original_request_mutation();

-- 3. Extracted & reviewed requirements
create table if not exists public.requirements (
  id text primary key,
  session_id text not null references public.analysis_sessions(id) on delete cascade,
  claim_code text not null,
  description text not null,
  exact_quote text not null default '',
  quote_verified boolean not null default false,
  char_start integer,
  char_end integer,
  category text not null,
  proposed_classification text not null check (proposed_classification in ('confirmed', 'unclear', 'missing')),
  classification text not null check (classification in ('confirmed', 'unclear', 'missing', 'rejected', 'needs_check')),
  confirmation_source text check (confirmation_source in ('explicitly_stated', 'human_verified', 'client_confirmed')),
  support_assessment_json jsonb not null default '{}'::jsonb,
  risk_flags_json jsonb not null default '[]'::jsonb,
  uncertainty_reason text not null default '',
  origin text not null default 'request',
  linked_fork_code text,
  human_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_requirements_session_id
  on public.requirements (session_id);

-- 4. Interpretation forks
create table if not exists public.interpretation_forks (
  id text primary key,
  session_id text not null references public.analysis_sessions(id) on delete cascade,
  fork_code text not null,
  title text not null,
  source_phrase text not null,
  char_start integer,
  char_end integer,
  quote_verified boolean not null default false,
  kind text not null check (kind in ('unclear', 'missing')),
  status text not null check (status in ('open', 'resolved', 'reopened', 'merged_no_fork')),
  differing_dimensions_json jsonb not null default '[]'::jsonb,
  depends_on_json jsonb not null default '[]'::jsonb,
  dependent_ids_json jsonb not null default '[]'::jsonb,
  priority_json jsonb not null default '{}'::jsonb,
  scenarios_json jsonb not null default '[]'::jsonb,
  merged_notes_json jsonb not null default '[]'::jsonb,
  client_question text not null,
  selected_reading_code text,
  custom_answer_text text,
  client_reply text,
  client_reply_at timestamptz,
  reopened_reason text,
  origin text not null default 'extraction',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_forks_session_id
  on public.interpretation_forks (session_id);

-- 5. Competing readings per fork
create table if not exists public.readings (
  id text primary key,
  fork_id text not null references public.interpretation_forks(id) on delete cascade,
  session_id text not null references public.analysis_sessions(id) on delete cascade,
  reading_code text not null,
  label text not null,
  summary text not null,
  assumption text not null,
  is_discarded boolean not null default false,
  discard_reason text,
  merged_from_json jsonb not null default '[]'::jsonb,
  dimensions_json jsonb not null default '{}'::jsonb,
  status text not null check (status in ('proposed', 'selected', 'rejected', 'merged')),
  rejected_reason text
);

create index if not exists idx_readings_fork_id
  on public.readings (fork_id);

-- 6. Client decisions and replies
create table if not exists public.client_decisions (
  id text primary key,
  session_id text not null references public.analysis_sessions(id) on delete cascade,
  fork_code text,
  missing_item_code text,
  claim_code text,
  action_type text not null,
  selected_reading_code text,
  rejected_reading_codes_json jsonb not null default '[]'::jsonb,
  client_reply_text text not null default '',
  human_approver text not null default 'Reviewer (session)',
  rationale text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_client_decisions_session_id
  on public.client_decisions (session_id);

-- 7. Decision history (strictly append-only)
create table if not exists public.decision_history (
  id text primary key,
  session_id text not null references public.analysis_sessions(id) on delete cascade,
  seq integer not null,
  event_type text not null,
  target_type text not null check (target_type in ('session', 'claim', 'fork', 'missing_item', 'brief')),
  target_code text not null,
  target_label text not null,
  previous_state text not null,
  new_state text not null,
  evidence text not null default '',
  actor text not null check (actor in ('human', 'deterministic_code', 'gemini_ai')),
  actor_label text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_decision_history_session_seq
  on public.decision_history (session_id, seq asc);

create or replace function public.prevent_history_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'decision_history is append-only and cannot be updated or deleted';
end;
$$;

drop trigger if exists trg_append_only_decision_history on public.decision_history;
create trigger trg_append_only_decision_history
  before update or delete on public.decision_history
  for each row execute function public.prevent_history_mutation();

-- Enable Row Level Security on every table (deny anon/public direct access by default).
alter table public.analysis_sessions enable row level security;
alter table public.original_requests enable row level security;
alter table public.requirements enable row level security;
alter table public.interpretation_forks enable row level security;
alter table public.readings enable row level security;
alter table public.client_decisions enable row level security;
alter table public.decision_history enable row level security;
