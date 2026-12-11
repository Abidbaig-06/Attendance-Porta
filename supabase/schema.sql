-- ============================================================================
-- Faculty Attendance Portal — Supabase PostgreSQL Schema & Row-Level Security
-- Run this entire script once in your Supabase Dashboard -> SQL Editor.
-- Every table is strictly isolated per authenticated faculty user (auth.uid()).
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Sections Registry
create table if not exists public.sections (
  id text primary key default ('sec_' || replace(gen_random_uuid()::text, '-', '')),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create unique index if not exists sections_user_name_idx
  on public.sections (user_id, lower(name));

alter table public.sections enable row level security;

drop policy if exists "Users manage own sections" on public.sections;
create policy "Users manage own sections"
  on public.sections
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Students Roster
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  roll text not null,
  name text not null,
  section text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists students_user_roll_idx
  on public.students (user_id, upper(roll));

create index if not exists students_user_section_idx
  on public.students (user_id, lower(section));

alter table public.students enable row level security;

drop policy if exists "Users manage own students" on public.students;
create policy "Users manage own students"
  on public.students
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Weekly Timetable Entries
create table if not exists public.timetable_entries (
  id text primary key default ('tt_' || replace(gen_random_uuid()::text, '-', '')),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  day text not null check (day in ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')),
  start_time text not null,
  end_time text not null,
  subject text not null,
  section text not null,
  classroom text not null,
  faculty text not null default '',
  faculty_phone text not null default '',
  period text not null default '',
  subject_key text not null default '',
  color text not null default '#2563eb',
  created_at timestamptz not null default now()
);

create index if not exists timetable_user_day_sec_idx
  on public.timetable_entries (user_id, day, lower(section));

alter table public.timetable_entries enable row level security;

drop policy if exists "Users manage own timetable" on public.timetable_entries;
create policy "Users manage own timetable"
  on public.timetable_entries
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Attendance Sessions & Historical Snapshots
create table if not exists public.attendance_sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  date text not null,
  period text not null default '',
  start_time text not null default '',
  end_time text not null default '',
  classroom text not null default '',
  timetable_entry_id text,
  subject text not null default '',
  section text not null default '',
  faculty_name text not null default '',
  faculty_phone text not null default '',
  total integer not null default 0,
  present_count integer not null default 0,
  absent_count integer not null default 0,
  percentage text not null default '0.0',
  absent_rolls jsonb not null default '[]'::jsonb,
  present_rolls jsonb not null default '[]'::jsonb,
  attendance jsonb not null default '{}'::jsonb,
  timestamp timestamptz not null default now()
);

create index if not exists sessions_user_date_idx
  on public.attendance_sessions (user_id, date desc, timestamp desc);

alter table public.attendance_sessions enable row level security;

drop policy if exists "Users manage own attendance sessions" on public.attendance_sessions;
create policy "Users manage own attendance sessions"
  on public.attendance_sessions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Faculty WhatsApp Contacts
create table if not exists public.faculty_contacts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  phone text not null,
  created_at timestamptz not null default now()
);

alter table public.faculty_contacts enable row level security;

drop policy if exists "Users manage own faculty contacts" on public.faculty_contacts;
create policy "Users manage own faculty contacts"
  on public.faculty_contacts
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
