-- ================================================
-- FinTrack — Supabase Schema
-- Запустите этот файл в SQL Editor вашего Supabase проекта
-- ================================================

-- Таблица доходов
create table if not exists income (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  amount numeric not null,
  company text not null,
  category text not null,
  date text not null,
  note text,
  created_at timestamptz default now()
);

-- Таблица расходов
create table if not exists expenses (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  name text not null,
  store text,
  amount numeric not null,
  category text not null,
  type text not null default 'once',
  date text not null,
  recur_days integer,
  items jsonb,
  created_at timestamptz default now()
);

-- Таблица кредитов
create table if not exists credits (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  name text not null,
  bank text,
  total numeric not null,
  balance numeric not null,
  monthly numeric,
  min_payment numeric,
  rate numeric,
  pay_type text default 'monthly',
  days integer,
  next_date text not null,
  created_at timestamptz default now()
);

-- Row Level Security — каждый видит только свои данные
alter table income enable row level security;
alter table expenses enable row level security;
alter table credits enable row level security;

create policy "Users see own income"    on income    for all using (auth.uid() = user_id);
create policy "Users see own expenses"  on expenses  for all using (auth.uid() = user_id);
create policy "Users see own credits"   on credits   for all using (auth.uid() = user_id);
