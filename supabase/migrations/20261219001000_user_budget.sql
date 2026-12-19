-- ============================================================================
-- 사용자 예산
--   user_budget  사용자마다 한 행인 현금, 검토 가능한 금액, 대출, 걸린 제약
--
-- 새 표만 더하는 확장 단계
-- ============================================================================

begin;

-- 연소득과 기존 대출 원리금의 칸을 만들지 말 것
--   - 저장하지 않는다고 화면에서 알리는 값
create table public.user_budget (
  -- 익명 로그인도 auth.users에 행이 있음
  --   - 구글로 승격해도 id가 유지되어 이 행이 그대로 따라감
  user_id uuid primary key default auth.uid()
    references auth.users (id) on delete cascade,
  cash_manwon integer not null,
  max_price_manwon integer not null,
  loan_manwon integer not null,
  binding_constraint text not null,
  -- 계산한 날 (KST)
  --   - 금리와 규제 값이 바뀐 뒤 언제 계산한 값인지 알리는 용도
  as_of date not null,
  -- 입력칸의 상한과 같은 값
  constraint user_budget_cash_range_chk
    check (cash_manwon >= 0 and cash_manwon <= 9999999),
  -- 대출의 실제 상한은 규제 값이라 여기에 적지 않음
  --   - 현금과 같은 범위로만 막아 터무니없는 값과 integer 넘침을 거름
  constraint user_budget_loan_range_chk
    check (loan_manwon >= 0 and loan_manwon <= 9999999),
  -- 사용자는 자기 행을 API로 직접 쓸 수 있음
  --   - 서버 계산을 거치지 않은 값이라도 셋이 서로 맞아야 함
  constraint user_budget_sum_chk
    check (max_price_manwon = cash_manwon + loan_manwon),
  -- 계산 함수가 돌려주는 값과 같은 목록
  constraint user_budget_binding_chk
    check (binding_constraint in ('ltv', 'first_home_ltv', 'dsr', 'amount_cap'))
);

alter table public.user_budget enable row level security;

-- auth.uid()를 select로 감싸면 행마다가 아닌 문장마다 한 번 계산
create policy user_budget_select_own on public.user_budget
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy user_budget_insert_own on public.user_budget
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy user_budget_update_own on public.user_budget
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy user_budget_delete_own on public.user_budget
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- RLS만 걸고 GRANT가 없으면 42501
--   - 익명 로그인 사용자의 역할은 anon이 아닌 authenticated
-- service_role에도 주지 않음
--   - 수집 배치가 쓰는 역할이고 RLS를 건너뜀
--   - 이 표를 읽거나 쓸 일이 없음
revoke all on table public.user_budget
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.user_budget to authenticated;

commit;
