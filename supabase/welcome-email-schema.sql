create table if not exists public.welcome_email_receipts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'claimed' check (status in ('claimed','accepted','failed')),
  attempted_at timestamptz not null default now()
);
alter table public.welcome_email_receipts enable row level security;
revoke all on public.welcome_email_receipts from public, anon, authenticated;
grant select,insert,update on public.welcome_email_receipts to service_role;
