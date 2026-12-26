-- 체험용으로 넣은 저장과 기록을 가리는 칸
--   - 사용자가 직접 만든 행은 false

alter table public.saved_complex
  add column if not exists is_example boolean not null default false;

-- visit_record의 UPDATE 권한은 칸 목록으로 줌
--   - 이 칸을 그 목록에 넣지 말 것
--   - 넣으면 예시 표시를 사용자가 지울 수 있음
alter table public.visit_record
  add column if not exists is_example boolean not null default false;

-- 예시 저장과 예시 기록을 한 트랜잭션으로 넣음
--   - 호출한 사람의 권한으로 실행
--     - RLS와 표의 GRANT를 그대로 지남
--   - 넣을 행은 앱이 만들어 넘김
--     - 저장 당시 값의 계산이 앱에 있음
--   - 예시가 하나라도 있는 사용자에게는 넣지 않음
--   - 사용자가 직접 만든 행과 겹치는 곳은 건너뜀
create or replace function public.add_example_rows(
  p_saved jsonb,
  p_visits jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_saved integer;
  v_visits integer;
begin
  if v_user is null then
    raise exception 'no session' using errcode = '28000';
  end if;
  if jsonb_typeof(p_saved) is distinct from 'array'
    or jsonb_typeof(p_visits) is distinct from 'array'
    or jsonb_array_length(p_saved) > 5
    or jsonb_array_length(p_visits) > 3 then
    raise exception 'bad rows' using errcode = '22023';
  end if;

  -- 같은 사용자의 두 요청을 차례로 지나가게 함
  --   - 잠금이 없으면 둘 다 예시 없음을 보고 각자 넣음
  perform pg_advisory_xact_lock(
    hashtextextended('add_example_rows:' || v_user::text, 0)
  );

  if exists (
    select 1 from public.saved_complex
    where user_id = v_user and is_example
  ) or exists (
    select 1 from public.visit_record
    where user_id = v_user and is_example
  ) then
    return jsonb_build_object('saved', 0, 'visits', 0);
  end if;

  insert into public.saved_complex (user_id, apt_seq, group_id, is_example)
  select v_user, r.apt_seq, r.group_id, true
  from jsonb_to_recordset(p_saved) as r(apt_seq text, group_id text)
  on conflict do nothing;
  get diagnostics v_saved = row_count;

  insert into public.visit_record (
    user_id, apt_seq, group_id, viewpoint, visited_at, weather, floor,
    light_level, facing, noise_level, noise_source, slope,
    jeonse_listing_count, jeonse_agent_count, nego_manwon, stress_answer,
    memo, next_action, viewpoint_same, snapshot_data, is_example
  )
  select
    v_user, r.apt_seq, r.group_id, r.viewpoint, r.visited_at, r.weather,
    r.floor, r.light_level, r.facing, r.noise_level, r.noise_source, r.slope,
    r.jeonse_listing_count, r.jeonse_agent_count, r.nego_manwon,
    r.stress_answer, r.memo, r.next_action, r.viewpoint_same,
    r.snapshot_data, true
  from jsonb_to_recordset(p_visits) as r(
    apt_seq text, group_id text, viewpoint text, visited_at timestamptz,
    weather text, floor smallint,
    light_level text, facing text, noise_level text, noise_source text,
    slope text,
    jeonse_listing_count integer, jeonse_agent_count integer,
    nego_manwon integer, stress_answer text,
    memo text, next_action text, viewpoint_same boolean, snapshot_data jsonb
  )
  on conflict do nothing;
  get diagnostics v_visits = row_count;

  return jsonb_build_object('saved', v_saved, 'visits', v_visits);
end;
$$;

revoke all on function public.add_example_rows(jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.add_example_rows(jsonb, jsonb)
  to authenticated;
