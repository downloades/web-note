-- =============================================================================
-- 1인 전용 개인용 웹 쪽지 및 메모 시스템 - Supabase Schema & RLS
-- =============================================================================
-- Supabase SQL Editor에 전체 내용을 복사하여 실행하세요.
-- =============================================================================

-- 0. UUID 확장 활성화 (기본 활성화되어 있으나 안전을 위해 포함)
create extension if not exists "pgcrypto";

-- 1. folders 테이블
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#0D9488',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_folders_user_id on public.folders(user_id);
create index if not exists idx_folders_sort_order on public.folders(user_id, sort_order);

-- 2. notes 테이블
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid null references public.folders(id) on delete set null,
  title text not null default '',
  content text not null default '',
  is_starred boolean not null default false,
  is_draft boolean not null default false,
  is_read boolean not null default true,
  is_deleted boolean not null default false,
  deleted_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 기존 테이블에 휴지통 컬럼이 없는 경우 안전하게 추가
alter table public.notes add column if not exists is_deleted boolean not null default false;
alter table public.notes add column if not exists deleted_at timestamptz null;

create index if not exists idx_notes_user_id on public.notes(user_id);
create index if not exists idx_notes_folder_id on public.notes(folder_id);
create index if not exists idx_notes_created_at on public.notes(user_id, created_at desc);

-- updated_at 자동 갱신 트리거
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_notes_updated_at on public.notes;
create trigger set_notes_updated_at
  before update on public.notes
  for each row
  execute function public.handle_updated_at();

-- 3. attachments 테이블
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  note_id uuid not null references public.notes(id) on delete cascade,
  file_name text not null,
  file_path text not null,
  file_size bigint not null default 0,
  mime_type text not null default 'application/octet-stream',
  created_at timestamptz not null default now()
);

create index if not exists idx_attachments_user_id on public.attachments(user_id);
create index if not exists idx_attachments_note_id on public.attachments(note_id);

-- =============================================================================
-- 4. RLS (Row Level Security) 정책 설정
--    로그인한 본인(auth.uid() = user_id) 외에는 읽기/쓰기/수정/삭제 절대 불가
-- =============================================================================

alter table public.folders enable row level security;
alter table public.notes enable row level security;
alter table public.attachments enable row level security;

-- folders RLS
drop policy if exists "folders_select_own" on public.folders;
create policy "folders_select_own"
  on public.folders for select
  using (auth.uid() = user_id);

drop policy if exists "folders_insert_own" on public.folders;
create policy "folders_insert_own"
  on public.folders for insert
  with check (auth.uid() = user_id);

drop policy if exists "folders_update_own" on public.folders;
create policy "folders_update_own"
  on public.folders for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "folders_delete_own" on public.folders;
create policy "folders_delete_own"
  on public.folders for delete
  using (auth.uid() = user_id);

-- notes RLS
drop policy if exists "notes_select_own" on public.notes;
create policy "notes_select_own"
  on public.notes for select
  using (auth.uid() = user_id);

drop policy if exists "notes_insert_own" on public.notes;
create policy "notes_insert_own"
  on public.notes for insert
  with check (auth.uid() = user_id);

drop policy if exists "notes_update_own" on public.notes;
create policy "notes_update_own"
  on public.notes for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_delete_own"
  on public.notes for delete
  using (auth.uid() = user_id);

-- attachments RLS
drop policy if exists "attachments_select_own" on public.attachments;
create policy "attachments_select_own"
  on public.attachments for select
  using (auth.uid() = user_id);

drop policy if exists "attachments_insert_own" on public.attachments;
create policy "attachments_insert_own"
  on public.attachments for insert
  with check (auth.uid() = user_id);

drop policy if exists "attachments_update_own" on public.attachments;
create policy "attachments_update_own"
  on public.attachments for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "attachments_delete_own" on public.attachments;
create policy "attachments_delete_own"
  on public.attachments for delete
  using (auth.uid() = user_id);

-- =============================================================================
-- 5. Storage 버킷 ('attachments', Private) 및 Storage RLS 정책
-- =============================================================================
-- 비공개 버킷 생성 (파일당 최대 50MB = 52428800 bytes)
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 52428800)
on conflict (id) do update
  set public = false,
      file_size_limit = 52428800;

-- Storage 객체 경로 규칙: {user_id}/{note_id}/{timestamp}_{filename}
-- storage.foldername(name)[1] 이 auth.uid()::text 와 일치해야 하며, owner = auth.uid() 조건도 함께 검증
drop policy if exists "storage_attachments_select_own" on storage.objects;
create policy "storage_attachments_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_attachments_insert_own" on storage.objects;
create policy "storage_attachments_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_attachments_update_own" on storage.objects;
create policy "storage_attachments_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_attachments_delete_own" on storage.objects;
create policy "storage_attachments_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.folders to authenticated;
grant select, insert, update, delete on public.notes to authenticated;
grant select, insert, update, delete on public.attachments to authenticated;

-- 4. note_reads 테이블 (기기 UUID별 읽음 상태 관리)
create table if not exists public.note_reads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  note_id uuid not null references public.notes(id) on delete cascade,
  device_id text not null,
  note_version timestamptz not null,
  read_at timestamptz not null default now(),
  unique (note_id, device_id)
);

create index if not exists idx_note_reads_user_device
  on public.note_reads(user_id, device_id);

alter table public.note_reads enable row level security;

drop policy if exists "note_reads_select_own" on public.note_reads;
create policy "note_reads_select_own"
  on public.note_reads for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "note_reads_insert_own" on public.note_reads;
create policy "note_reads_insert_own"
  on public.note_reads for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "note_reads_update_own" on public.note_reads;
create policy "note_reads_update_own"
  on public.note_reads for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "note_reads_delete_own" on public.note_reads;
create policy "note_reads_delete_own"
  on public.note_reads for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.note_reads to authenticated;
ALTER FUNCTION public.handle_updated_at() SET search_path = '';

-- =============================================================================
-- 6. note_shares 테이블 (외부 공유 임시 링크 - 24시간 후 자동 만료)
-- =============================================================================
create table if not exists public.note_shares (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_note_shares_token on public.note_shares(token);
create index if not exists idx_note_shares_note_id on public.note_shares(note_id);
create index if not exists idx_note_shares_user_id on public.note_shares(user_id);

alter table public.note_shares enable row level security;

drop policy if exists "note_shares_select_own" on public.note_shares;
create policy "note_shares_select_own"
  on public.note_shares for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "note_shares_insert_own" on public.note_shares;
create policy "note_shares_insert_own"
  on public.note_shares for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "note_shares_update_own" on public.note_shares;
create policy "note_shares_update_own"
  on public.note_shares for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "note_shares_delete_own" on public.note_shares;
create policy "note_shares_delete_own"
  on public.note_shares for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.note_shares to authenticated;

-- =============================================================================
-- 7. attachment_deletion_logs 테이블 (첨부 파일함에서 삭제된 파일 이력)
-- =============================================================================
create table if not exists public.attachment_deletion_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  note_id uuid not null references public.notes(id) on delete cascade,
  file_name text not null,
  file_size bigint not null default 0,
  deleted_at timestamptz not null default now()
);

create index if not exists idx_attachment_deletion_logs_note_id
  on public.attachment_deletion_logs(user_id, note_id, deleted_at desc);

alter table public.attachment_deletion_logs enable row level security;

drop policy if exists "attachment_deletion_logs_select_own" on public.attachment_deletion_logs;
create policy "attachment_deletion_logs_select_own"
  on public.attachment_deletion_logs for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "attachment_deletion_logs_insert_own" on public.attachment_deletion_logs;
create policy "attachment_deletion_logs_insert_own"
  on public.attachment_deletion_logs for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "attachment_deletion_logs_delete_own" on public.attachment_deletion_logs;
create policy "attachment_deletion_logs_delete_own"
  on public.attachment_deletion_logs for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, delete on public.attachment_deletion_logs to authenticated;

-- =============================================================================
-- 8. push_subscriptions 테이블 (기기별 Web Push 알림 구독 관리)
-- =============================================================================
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text null,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own"
  on public.push_subscriptions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
create policy "push_subscriptions_insert_own"
  on public.push_subscriptions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
create policy "push_subscriptions_update_own"
  on public.push_subscriptions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own"
  on public.push_subscriptions for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- =============================================================================
-- 9. Supabase Realtime Publication 활성화 (실시간 PC <-> 모바일 동기화)
-- =============================================================================
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['notes', 'folders', 'attachments', 'note_reads'] loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- =============================================================================
-- 7. 휴지통 30일 경과 쪽지 자동 영구 삭제 참고 SQL
--    (실제 스토리지 파일 포함 정리는 /api/cron/cleanup-trash 에서 수행)
-- =============================================================================
-- delete from public.notes
-- where is_deleted = true
--   and deleted_at is not null
--   and deleted_at < now() - interval '30 days';
