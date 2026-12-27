begin;

-- 구마다의 최저 거래금액을 한번에 돌려줌
--   - 한 행 = 구 하나
--   - up_to_boundary는 그룹의 가장 넓은 전용면적이 경계 이하인 그룹의 최저가
--   - above_boundary는 경계를 넘는 그룹의 최저가
--   - 창 안에 유효 거래가 있는 그룹만 봄
--   - 그런 그룹이 하나도 없는 구는 행이 없음
--   - security invoker로 둘 것
--     - 부른 역할이 search_group_view를 읽을 수 있는 만큼만 보임
create or replace function public.district_floor_prices(p_boundary_area numeric)
returns table (sgg_cd text, up_to_boundary integer, above_boundary integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    groups.sgg_cd,
    min(groups.min_price) filter (where groups.max_area <= p_boundary_area),
    min(groups.min_price) filter (where groups.max_area > p_boundary_area)
  from public.search_group_view as groups
  where groups.valid_count > 0
    and groups.sgg_cd is not null
  group by groups.sgg_cd
$$;

revoke all on function public.district_floor_prices(numeric) from public;
grant execute on function public.district_floor_prices(numeric)
  to anon, authenticated, service_role;

comment on function public.district_floor_prices(numeric) is
  '구마다의 창 안 최저 거래금액(만원), 경계 면적 이하와 초과로 나눔';

commit;
