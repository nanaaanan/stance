-- ============================================================================
-- 가장 가까운 역과 초등학교
--   place            역과 초등학교의 위치
--   complex_nearest  단지마다 가장 가까운 역과 초등학교, 직선거리
--
-- 새 표와 함수만 더하는 확장 단계
-- ============================================================================

begin;

-- public이 아닌 extensions에 설치
--   - PostGIS는 설치한 스키마에 spatial_ref_sys 표를 만듦
--   - public에 두면 그 표가 API로 노출
create extension if not exists postgis with schema extensions;

create table public.place (
  place_id text primary key check (place_id <> ''),
  kind text not null check (kind in ('역', '초등학교')),
  name text not null check (name <> ''),
  line text check (line <> ''),
  lat numeric(10,7) not null,
  lon numeric(10,7) not null,
  -- st_makepoint의 인자는 경도가 먼저
  --   - 순서를 바꿔도 오류 없이 다른 나라의 점이 됨
  -- 생성 칸으로 둔 이유
  --   - 적재기가 lat, lon만 고쳐도 점이 따라 바뀜
  geog extensions.geography(Point, 4326) not null generated always as (
    extensions.st_setsrid(
      extensions.st_makepoint(lon::double precision, lat::double precision), 4326
    )::extensions.geography
  ) stored,
  -- complex의 좌표 범위와 같은 값
  --   - 위도와 경도를 바꿔 넣으면 두 제약에 모두 걸림
  constraint place_lat_range_chk check (lat >= 33 and lat <= 39),
  constraint place_lon_range_chk check (lon >= 124 and lon <= 132),
  constraint place_line_chk check ((kind = '역') = (line is not null))
);

-- 종류마다 부분 인덱스
--   - 최근접 조회는 항상 한 종류 안에서 찾음
--   - 인덱스 하나에 두 종류를 담으면 다른 종류의 점을 건너뛰며 탐색
create index place_station_geog_idx on public.place using gist (geog) where kind = '역';
create index place_school_geog_idx on public.place using gist (geog) where kind = '초등학교';

-- 좌표가 없는 단지는 행이 없음
--   - 0이나 NULL로 채운 행을 두지 않음
create table public.complex_nearest (
  apt_seq text primary key references public.complex (apt_seq),
  station_id text not null references public.place (place_id),
  station_m integer not null check (station_m >= 0),
  school_id text not null references public.place (place_id),
  school_m integer not null check (school_m >= 0),
  refreshed_at timestamptz not null
);

create function public.refresh_complex_nearest() returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '25s'
as $$
declare
  v_refreshed_at timestamptz;
  v_result jsonb;
begin
  -- 두 갱신이 겹치면 늦게 끝난 옛 계산이 새 결과를 덮음
  lock table public.complex_nearest in exclusive mode;

  -- 한 종류가 비어 있으면 아래 조인이 0행이 되어 거리 전체를 지움
  if not exists (select 1 from public.place where kind = '역')
    or not exists (select 1 from public.place where kind = '초등학교') then
    raise exception 'place에 역이나 초등학교가 없음';
  end if;

  v_refreshed_at := now();

  -- 계산, 삭제, 쓰기를 한 문장으로 유지
  --   - plpgsql은 문장마다 새 스냅샷
  --   - 나누면 사이에 바뀐 좌표가 한쪽에만 반영
  -- 거리는 찾기와 저장 모두 구면
  --   - geography의 <->는 구면, st_distance의 기본값은 타원체
  --   - 섞으면 인덱스가 찾은 1위가 저장할 거리의 1위가 아닐 수 있음
  -- kind 조건은 상수로 두 번 적음
  --   - 변수로 받으면 부분 인덱스를 쓰지 못함
  -- place_id 정렬은 같은 자리에 있는 환승역의 순서를 고정
  with points as materialized (
    select
      complex.apt_seq,
      extensions.st_setsrid(
        extensions.st_makepoint(complex.lon::double precision, complex.lat::double precision),
        4326
      )::extensions.geography as geog
    from public.complex as complex
    where complex.lat is not null and complex.lon is not null
  ), calc as materialized (
    select
      points.apt_seq,
      station.place_id as station_id,
      round(station.meters)::integer as station_m,
      school.place_id as school_id,
      round(school.meters)::integer as school_m
    from points
    cross join lateral (
      select place.place_id,
        extensions.st_distance(place.geog, points.geog, false) as meters
      from public.place as place
      where place.kind = '역'
      order by place.geog operator(extensions.<->) points.geog, place.place_id
      limit 1
    ) as station
    cross join lateral (
      select place.place_id,
        extensions.st_distance(place.geog, points.geog, false) as meters
      from public.place as place
      where place.kind = '초등학교'
      order by place.geog operator(extensions.<->) points.geog, place.place_id
      limit 1
    ) as school
  ), removed as (
    delete from public.complex_nearest as nearest
    where not exists (select 1 from calc where calc.apt_seq = nearest.apt_seq)
    returning nearest.apt_seq
  ), written as (
    insert into public.complex_nearest as nearest (
      apt_seq, station_id, station_m, school_id, school_m, refreshed_at
    )
    select calc.apt_seq, calc.station_id, calc.station_m, calc.school_id, calc.school_m,
      v_refreshed_at
    from calc
    on conflict (apt_seq) do update set
      station_id = excluded.station_id,
      station_m = excluded.station_m,
      school_id = excluded.school_id,
      school_m = excluded.school_m,
      refreshed_at = excluded.refreshed_at
    -- 값이 같은 행은 건드리지 않음
    --   - 두 번째 실행의 바뀐 행이 0이어야 멱등을 확인할 수 있음
    where (nearest.station_id, nearest.station_m, nearest.school_id, nearest.school_m)
      is distinct from
      (excluded.station_id, excluded.station_m, excluded.school_id, excluded.school_m)
    -- xmax가 0이면 새로 넣은 행, 아니면 고친 행
    returning (nearest.xmax = 0) as inserted
  )
  select jsonb_build_object(
    'refreshed_at', v_refreshed_at,
    'complex_with_coord', (select count(*) from calc),
    'inserted_rows', (select count(*) from written where inserted),
    'updated_rows', (select count(*) from written where not inserted),
    'deleted_rows', (select count(*) from removed),
    'max_station_m', (select max(station_m) from calc),
    'max_school_m', (select max(school_m) from calc)
  ) into v_result;

  return v_result;
end;
$$;

alter table public.place enable row level security;
alter table public.complex_nearest enable row level security;

create policy place_public_read on public.place
  for select to anon, authenticated using (true);
create policy complex_nearest_public_read on public.complex_nearest
  for select to anon, authenticated using (true);

-- 새 표에는 기본 권한이 자동으로 붙으므로 먼저 전부 회수
revoke all on table public.place, public.complex_nearest
  from anon, authenticated, service_role;
grant select on table public.place, public.complex_nearest
  to anon, authenticated, service_role;
-- place는 적재 스크립트가 upsert
-- complex_nearest는 service_role에도 쓰기를 주지 않음
--   - 쓰는 경로를 갱신 함수 하나로 한정
grant insert, update on table public.place to service_role;

revoke execute on function public.refresh_complex_nearest()
  from public, anon, authenticated;
grant execute on function public.refresh_complex_nearest() to service_role;

comment on table public.place is '역과 초등학교의 위치. data/places.csv를 적재';
comment on column public.place.place_id is
  '초등학교는 원본의 학교ID, 역은 노선명:역사명';
comment on column public.place.line is '역의 노선명. 초등학교는 NULL';
comment on column public.place.geog is 'lat, lon에서 만들어지는 점. 최근접 조회의 인덱스 대상';
comment on table public.complex_nearest is
  '단지마다 가장 가까운 역과 초등학교. 좌표가 없는 단지는 행이 없음';
comment on column public.complex_nearest.station_m is
  '가장 가까운 역까지의 구면 직선거리(m). 걷는 거리가 아님';
comment on column public.complex_nearest.school_m is
  '가장 가까운 초등학교까지의 구면 직선거리(m). 배정 학교와 무관';
comment on column public.complex_nearest.refreshed_at is
  '이 행의 값이 마지막으로 바뀐 시각. 값이 같은 갱신에서는 그대로';

-- 갱신 함수에 문장 제한이 남아 있지 않으면 적용 전체를 실패시킴
--   - 빠지면 API 역할의 8초 제한이 적용
do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_proc as p
    join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'refresh_complex_nearest'
      and p.proconfig @> array['statement_timeout=25s']
  ) then
    raise exception '갱신 함수의 statement_timeout 설정 누락';
  end if;
end;
$$;

commit;
