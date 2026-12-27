-- ============================================================================
-- 공동주택 관리정보
--   kapt_info          관리정보 파일의 복도, 난방, 주차대수, 세대수
--   complex_kapt_view  단지마다 그 값을 이어 읽는 뷰
--
-- 기존 표를 바꾸거나 지우지 않는 확장 단계만 수행
-- ============================================================================

begin;

set local lock_timeout = '5s';

-- complex.kapt_code에서 이 표로 FK를 걸지 않음
--   - 대응표 적재와 이 표의 적재가 서로의 순서에 묶이지 않게 함
-- 주차대수와 세대수의 0은 저장하지 않음
--   - 원본의 0은 값이 없다는 뜻으로 쓰여 NULL로 적재
create table public.kapt_info (
  kapt_code text primary key check (kapt_code <> ''),
  kapt_name text not null check (kapt_name <> ''),
  corridor_type text check (corridor_type in ('계단식', '혼합식', '복도식', '기타')),
  heating_type text check (heating_type in ('개별난방', '지역난방', '중앙난방', '기타')),
  parking_count integer check (parking_count > 0),
  households integer check (households > 0),
  loaded_at timestamptz not null default now()
);

-- 코드를 여러 단지가 나눠 쓰면 값을 가림
--   - 떨어져 있는 단지들이 한 관리 단위의 값을 함께 쓰게 되는 것을 막음
--   - 좌표 적재와 complex_registry_view의 세대수가 같은 규칙
create view public.complex_kapt_view
with (security_invoker = true)
as
with shared as (
  select
    apt_seq,
    kapt_code,
    case when kapt_code is not null
      then count(*) over (partition by kapt_code)
    end as kapt_shared_count
  from public.complex
)
select
  shared.apt_seq,
  shared.kapt_code,
  shared.kapt_shared_count,
  info.kapt_name,
  info.corridor_type,
  info.heating_type,
  info.parking_count,
  info.households
from shared
left join public.kapt_info as info
  on info.kapt_code = shared.kapt_code
  and shared.kapt_shared_count = 1;

alter table public.kapt_info enable row level security;

create policy kapt_info_public_read on public.kapt_info
  for select to anon, authenticated using (true);

-- 새 표와 뷰에는 기본 권한이 자동으로 붙으므로 먼저 전부 회수
revoke all on table public.kapt_info, public.complex_kapt_view
  from anon, authenticated, service_role;
grant select on table public.kapt_info, public.complex_kapt_view
  to anon, authenticated, service_role;
-- 적재 스크립트가 upsert
--   - delete는 파일에서 빠진 코드를 사람이 지울 때 사용
grant insert, update, delete on table public.kapt_info to service_role;

comment on table public.kapt_info is
  'K-apt 관리정보 파일의 단지별 속성. data/seoul-apt-info.csv를 적재';
comment on column public.kapt_info.kapt_name is
  '관리정보 파일의 단지 이름. 거래 단지의 이름과 다를 수 있음';
comment on column public.kapt_info.parking_count is
  '주차대수. 원본이 비었거나 0이면 NULL';
comment on column public.kapt_info.households is
  '관리정보 파일의 전체 세대수. 원본이 비었거나 0이면 NULL. 세대당 주차대수의 분모';
comment on view public.complex_kapt_view is
  '거래 단지별 관리정보. 코드를 여러 단지가 나눠 쓰면 값을 가림';
comment on column public.complex_kapt_view.kapt_shared_count is
  '같은 kapt_code를 쓰는 단지 수. 코드가 없으면 NULL';

commit;
