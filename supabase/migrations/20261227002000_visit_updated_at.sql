-- ============================================================================
-- 임장 기록의 마지막 수정 시각
--   두 곳에서 같은 기록을 고칠 때 늦은 쪽이 앞의 답을 덮지 않게 하는 표시
--   앱은 읽을 때 받은 값을 고쳐쓰기의 조건(updated_at = 받은 값)으로 돌려보냄
--
-- 칸과 트리거를 더하기만 하는 확장 단계
-- ============================================================================

begin;

-- 이미 있는 행은 이 SQL을 실행한 시각을 받음
alter table public.visit_record
  add column if not exists updated_at timestamptz not null default now();

-- 고칠 때마다 표시를 반드시 다른 값으로 올림
--   - now()로 바꾸지 말 것
--     - 트랜잭션이 시작한 시각이라 한 트랜잭션의 두 UPDATE가 같은 값을 받음
--   - 옛 값보다 1마이크로초는 뒤가 되게 함
--     - 서버 시계가 뒤로 가도 표시가 그대로 남지 않음
create or replace function public.touch_visit_record()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := greatest(
    clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

drop trigger if exists visit_record_touch on public.visit_record;
create trigger visit_record_touch
  before update on public.visit_record
  for each row execute function public.touch_visit_record();

-- updated_at은 visit_record의 UPDATE 권한 칸 목록에 넣지 않음
--   - 값은 트리거만 넣고 트리거는 칸 권한이 없어도 동작
--   - 사용자가 보낸 값은 받아도 트리거가 덮으므로 권한을 줄 까닭이 없음

commit;
