-- ============================================================================
-- 단지 좌표
--   complex에 위도, 경도, 좌표 출처 칸을 더함
--
-- 기존 칸을 바꾸거나 지우지 않는 확장 단계만 수행
-- ============================================================================

begin;

-- 잠금을 얻지 못하면 기다리지 않고 실패
--   - ALTER TABLE이 줄을 서면 그 뒤에 온 읽기도 함께 대기
set local lock_timeout = '5s';

-- lat도 정수부 3자리
--   - numeric(9,7)이면 뒤바뀐 좌표(위도 칸에 127)가 범위 제약보다 자릿수 오류에 먼저 걸림
alter table public.complex
  add column if not exists lat numeric(10,7),
  add column if not exists lon numeric(10,7),
  add column if not exists coord_source text;

-- 범위는 한국 전체
--   - 위도와 경도를 바꿔 넣으면 두 제약에 모두 걸림
--   - 범위가 없으면 뒤바뀐 좌표가 오류 없이 저장됨
alter table public.complex
  add constraint complex_lat_range_chk check (
    lat is null or (lat >= 33 and lat <= 39)
  ),
  add constraint complex_lon_range_chk check (
    lon is null or (lon >= 124 and lon <= 132)
  ),
  add constraint complex_coord_fields_chk check (
    (lat is null and lon is null and coord_source is null)
    or
    (lat is not null and lon is not null and coord_source is not null)
  ),
  add constraint complex_coord_source_chk check (
    coord_source is null or coord_source in ('관리정보')
  );

comment on column public.complex.lat is
  '단지 위치의 위도(WGS84). 좌표를 찾지 못한 단지는 NULL';
comment on column public.complex.lon is
  '단지 위치의 경도(WGS84). 좌표를 찾지 못한 단지는 NULL';
comment on column public.complex.coord_source is
  '좌표를 가져온 곳. 관리정보는 K-apt 관리정보 파일';

commit;
