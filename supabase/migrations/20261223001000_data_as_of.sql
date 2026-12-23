begin;

-- 매매 원장을 마지막으로 확인한 시각을 한 행에 적어 두는 표
--   - 화면이 요청마다 trade 전체에서 최댓값을 찾지 않게 함
--   - trade.last_seen_at에 인덱스를 걸지 않음
--     - 수집이 매일 고치는 칸이라 인덱스가 있으면 그 행들이 전부 인덱스를 다시 씀
create table public.data_as_of (
  -- 참만 허용해 행을 하나로 묶음
  id boolean primary key default true check (id),
  -- trade가 비어 있으면 NULL
  trade_last_seen_at timestamptz,
  refreshed_at timestamptz not null
);

create function public.refresh_data_as_of() returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '25s'
as $$
declare
  v_last_seen_at timestamptz;
  v_refreshed_at timestamptz;
begin
  v_refreshed_at := now();
  select max(trade.last_seen_at) into v_last_seen_at from public.trade as trade;

  insert into public.data_as_of (id, trade_last_seen_at, refreshed_at)
  values (true, v_last_seen_at, v_refreshed_at)
  on conflict (id) do update
    set trade_last_seen_at = excluded.trade_last_seen_at,
        refreshed_at = excluded.refreshed_at;

  return jsonb_build_object(
    'trade_last_seen_at', v_last_seen_at,
    'refreshed_at', v_refreshed_at
  );
end;
$$;

alter table public.data_as_of enable row level security;

create policy data_as_of_public_read on public.data_as_of
  for select to anon, authenticated using (true);

-- 쓰기는 위 함수만
--   - 어느 역할에도 쓰기 권한을 주지 않음
revoke all on table public.data_as_of from anon, authenticated, service_role;
grant select on table public.data_as_of to anon, authenticated, service_role;

-- 함수는 만들 때 누구나 실행할 수 있음
--   - 회수하지 않으면 익명 요청이 전체 스캔을 반복해 부를 수 있음
revoke execute on function public.refresh_data_as_of()
  from public, anon, authenticated;
grant execute on function public.refresh_data_as_of() to service_role;

comment on table public.data_as_of is
  '매매 원장을 마지막으로 확인한 시각. 한 행';
comment on column public.data_as_of.trade_last_seen_at is
  'trade.last_seen_at의 최댓값. 화면의 데이터 기준 시각';
comment on column public.data_as_of.refreshed_at is
  '위 값을 계산한 시각';

-- 첫 행을 채움
--   - 이 호출이 실패하면 표와 함수도 만들어지지 않음
select public.refresh_data_as_of();

commit;
