begin;

-- 한 행 = 단지의 표시그룹 하나
--   - 표시그룹이 없는 단지도 group_id가 NULL인 한 행으로 남김
--   - 그룹의 모수는 complex_area
--   - 통계 표에서 출발하면 통계 행이 없는 그룹이 목록에서 사라짐
--   - 통계 칸이 NULL이면 통계 행이 없는 것
--   - valid_count가 0이면 창 안에 유효 거래가 없는 것
create view public.search_group_view
with (security_invoker = true)
as
with group_area as (
  select
    area.apt_seq,
    area.group_id,
    -- refresh_trade_stats()의 labels와 같은 규칙
    case when min(area.group_label) = max(area.group_label)
      then min(area.group_label) end as group_label,
    min(area.exclu_use_ar) as min_area,
    max(area.exclu_use_ar) as max_area
  from public.complex_area as area
  where area.group_id is not null
  group by area.apt_seq, area.group_id
)
select
  complex.apt_seq,
  complex.apt_nm,
  complex.sgg_cd,
  group_area.group_id,
  group_area.group_label,
  group_area.min_area,
  group_area.max_area,
  stats.valid_count,
  stats.min_price,
  stats.max_price,
  stats.last_valid_ym,
  stats.excluded_direct,
  complex_stats.ungrouped_valid_count,
  complex_stats.window_end_ym
from public.complex as complex
left join group_area on group_area.apt_seq = complex.apt_seq
left join public.trade_group_stats as stats
  on stats.apt_seq = group_area.apt_seq and stats.group_id = group_area.group_id
left join public.trade_complex_stats as complex_stats
  on complex_stats.apt_seq = complex.apt_seq;

revoke all on table public.search_group_view from anon, authenticated, service_role;
grant select on table public.search_group_view to anon, authenticated, service_role;

comment on view public.search_group_view is
  '검색 목록의 한 줄, 단지의 표시그룹마다 한 행, 표시그룹이 없는 단지는 한 행';
comment on column public.search_group_view.sgg_cd is
  '그 단지의 거래가 가장 많이 조회된 구';
comment on column public.search_group_view.min_area is '표시그룹에 속한 전용면적의 최솟값';
comment on column public.search_group_view.max_area is '표시그룹에 속한 전용면적의 최댓값';
comment on column public.search_group_view.valid_count is
  '창 안 유효 거래건수, NULL은 통계 행 없음, 0은 창 안 거래 없음';
comment on column public.search_group_view.min_price is
  '표시그룹 전체의 창 안 최저 거래금액(만원), 어느 면적의 거래인지는 구분하지 않음';
comment on column public.search_group_view.ungrouped_valid_count is
  '단지의 창 안 유효 거래 중 표시그룹이 없는 건수';
comment on column public.search_group_view.window_end_ym is
  '통계 창의 끝 달, NULL은 통계를 아직 계산하지 않은 단지';

commit;
