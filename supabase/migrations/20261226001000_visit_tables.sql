-- ============================================================================
-- 저장한 단지와 임장 기록
--   saved_complex   사용자가 저장한 단지와 표시그룹
--   visit_record    단지에 가서 적은 체크리스트 한 장
--   user_viewpoint  사용자마다 한 행인 온보딩 답과 직접 고른 관점
--
-- 새 표만 더하는 확장 단계
-- ============================================================================

begin;

create table public.saved_complex (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  apt_seq text not null references public.complex (apt_seq) on delete restrict,
  -- complex_area의 group_id와 같은 값
  --   - FK를 걸지 않음
  --   - complex_area에서는 (apt_seq, group_id)가 유일하지 않음
  --   - trade_group_stats는 갱신 때 지우고 다시 넣고 거래 없는 그룹이 빠짐
  --   - NULL은 표시그룹 없이 단지만 저장한 것
  group_id text,
  created_at timestamptz not null default now(),
  -- nulls not distinct를 빼지 말 것
  --   - 빼면 group_id가 NULL인 행이 같은 단지에 여러 개 생김
  constraint saved_complex_once_uq
    unique nulls not distinct (user_id, apt_seq, group_id),
  constraint saved_complex_group_id_chk
    check (group_id is null or length(group_id) > 0)
);

-- saved_complex를 참조하지 않음
--   - 저장을 풀어도 기록이 남아야 함
--   - 단지와 표시그룹 키를 직접 갖고 유일성 규칙도 saved_complex와 같게 유지
create table public.visit_record (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  apt_seq text not null references public.complex (apt_seq) on delete restrict,
  group_id text,
  -- 이 기록이 쓰는 체크리스트 섹션
  viewpoint text not null,

  -- 두 관점이 함께 쓰는 칸
  visited_at timestamptz,
  weather text,
  floor smallint,

  -- 거주 섹션
  light_level text,
  facing text,
  noise_level text,
  noise_source text,
  slope text,

  -- 자산 섹션
  jeonse_listing_count integer,
  jeonse_agent_count integer,
  nego_manwon integer,
  stress_answer text,

  memo text,
  next_action text,
  -- 이 집을 보고도 관점이 같은지에 대한 답
  --   - false여도 viewpoint와 user_viewpoint는 바뀌지 않음
  viewpoint_same boolean,
  -- 기록을 만들 때의 가격, 판정, 예산
  --   - 안쪽 모양은 읽는 쪽이 검증
  snapshot_data jsonb not null,

  constraint visit_record_once_uq
    unique nulls not distinct (user_id, apt_seq, group_id),
  constraint visit_record_group_id_chk
    check (group_id is null or length(group_id) > 0),
  constraint visit_record_viewpoint_chk
    check (viewpoint in ('residence', 'asset')),
  -- 관점에 맞지 않는 섹션은 전부 비어 있어야 함
  --   - viewpoint를 바꾸는 UPDATE는 옛 섹션을 함께 NULL로 비워야 통과
  constraint visit_record_residence_only_chk check (
    viewpoint = 'residence'
    or num_nonnulls(light_level, facing, noise_level, noise_source, slope) = 0),
  constraint visit_record_asset_only_chk check (
    viewpoint = 'asset'
    or num_nonnulls(jeonse_listing_count, jeonse_agent_count, nego_manwon,
                    stress_answer) = 0),

  constraint visit_record_weather_chk
    check (weather in ('clear', 'cloudy', 'rain')),
  constraint visit_record_light_level_chk
    check (light_level in ('bright', 'normal', 'dark')),
  constraint visit_record_facing_chk
    check (facing in ('n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw')),
  constraint visit_record_noise_level_chk
    check (noise_level in ('quiet', 'normal', 'loud')),
  constraint visit_record_noise_source_chk
    check (char_length(noise_source) between 1 and 100),
  constraint visit_record_slope_chk
    check (slope in ('flat', 'gentle', 'steep')),
  constraint visit_record_jeonse_listing_count_chk
    check (jeonse_listing_count >= 0),
  -- 매물 수를 몇 곳에서 확인했는지라 0곳은 없음
  constraint visit_record_jeonse_agent_count_chk
    check (jeonse_agent_count >= 1),
  -- 예산 입력칸의 상한과 같은 값
  constraint visit_record_nego_manwon_chk
    check (nego_manwon >= 0 and nego_manwon <= 9999999),
  constraint visit_record_stress_answer_chk
    check (stress_answer in ('holds', 'tight', 'hard')),
  constraint visit_record_memo_chk
    check (char_length(memo) between 1 and 2000),
  constraint visit_record_next_action_chk
    check (next_action in ('revisit', 'keep', 'drop')),
  constraint visit_record_snapshot_chk check (
    jsonb_typeof(snapshot_data) = 'object'
    and octet_length(snapshot_data::text) <= 2000)
);

-- 값 목록은 viewpointAnswersSchema와 글자까지 같아야 함
--   - 한쪽을 고치면 다른 쪽도 고칠 것
-- 관점 결과를 칸으로 두지 않음
--   - 읽을 때 네 답과 chosen_direction으로 다시 구함
create table public.user_viewpoint (
  user_id uuid primary key default auth.uid()
    references auth.users (id) on delete cascade,
  q1 text not null,
  q2 text not null,
  q3 text not null,
  q4 text not null,
  -- 진단이 한쪽으로 정해지지 않았을 때 사용자가 직접 고른 쪽
  chosen_direction text,
  constraint user_viewpoint_q1_chk check (q1 in ('yes', 'no', 'unsure')),
  constraint user_viewpoint_q2_chk check (q2 in ('within', 'limit', 'unsure')),
  constraint user_viewpoint_q3_chk check (q3 in ('fine', 'not_fine', 'unsure')),
  constraint user_viewpoint_q4_chk check (q4 in ('pictured', 'not_yet')),
  constraint user_viewpoint_chosen_direction_chk
    check (chosen_direction in ('residence', 'asset'))
);

-- 정책만 만들고 RLS를 켜지 않으면 정책이 적용되지 않음
alter table public.saved_complex enable row level security;
alter table public.visit_record enable row level security;
alter table public.user_viewpoint enable row level security;

-- auth.uid()를 select로 감싸면 행마다 부르지 않고 한번만 계산
create policy saved_complex_select_own on public.saved_complex
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy saved_complex_insert_own on public.saved_complex
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy saved_complex_delete_own on public.saved_complex
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy visit_record_select_own on public.visit_record
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy visit_record_insert_own on public.visit_record
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy visit_record_update_own on public.visit_record
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy visit_record_delete_own on public.visit_record
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy user_viewpoint_select_own on public.user_viewpoint
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy user_viewpoint_insert_own on public.user_viewpoint
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy user_viewpoint_update_own on public.user_viewpoint
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy user_viewpoint_delete_own on public.user_viewpoint
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Supabase는 public의 새 표에 anon, authenticated, service_role 권한을 자동으로 줌
--   - 전부 걷고 필요한 것만 다시 줌
revoke all on table public.saved_complex
  from public, anon, authenticated, service_role;
revoke all on table public.visit_record
  from public, anon, authenticated, service_role;
revoke all on table public.user_viewpoint
  from public, anon, authenticated, service_role;

-- 고칠 칸이 없어 UPDATE를 주지 않음
--   - 저장은 on conflict do nothing으로 넣어 UPDATE 권한 없이 동작
grant select, insert, delete on table public.saved_complex to authenticated;

-- UPDATE는 답을 적는 칸에만 줌
--   - id, user_id, apt_seq, group_id가 빠져 기록을 다른 단지로 옮길 수 없음
--   - snapshot_data가 빠져 처음 만들 때의 값이 덮이지 않음
--   - 보낸 칸을 전부 덮는 upsert는 빠진 칸 때문에 권한 오류
--   - 만들기와 고쳐쓰기를 따로 보낼 것
--   - 칸을 더하는 마이그레이션은 그 칸을 이 목록에 넣을지 함께 정할 것
grant select, insert, delete on table public.visit_record to authenticated;
grant update (
  viewpoint, visited_at, weather, floor,
  light_level, facing, noise_level, noise_source, slope,
  jeonse_listing_count, jeonse_agent_count, nego_manwon, stress_answer,
  memo, next_action, viewpoint_same
) on table public.visit_record to authenticated;

grant select, insert, update, delete on table public.user_viewpoint to authenticated;

commit;
