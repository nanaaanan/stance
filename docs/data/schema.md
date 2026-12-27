# 실거래 원장 스키마

국토교통부 아파트 실거래 API 응답, 단지 마스터와 매매 파생값을 담는 9개 테이블, 수집 건수 변화 이력과 단지 명부 읽기를 위한 뷰 3개.

|                     |                                                         |
| ------------------- | ------------------------------------------------------- |
| DDL                 | `supabase/migrations/20260818104853_deal_tables.sql`    |
| 단지 마스터 DDL     | `supabase/migrations/20260922115132_complex_master_tables.sql` |
| 단지 명부 확장 DDL | `supabase/migrations/20261104223723_complex_registry_columns.sql` |
| 단지 명부 읽기 뷰 DDL | `supabase/migrations/20261105224617_complex_registry_views.sql` |
| 단지 좌표 DDL | `supabase/migrations/20261201001000_complex_coords.sql` |
| 역, 초등학교 위치와 최근접 거리 DDL | `supabase/migrations/20261218001000_complex_nearest.sql` |
| 매매 파생값 DDL | `supabase/migrations/20261117000000_trade_stats.sql` |
| 수집 건수 이력 뷰 DDL | `supabase/migrations/20260906092758_collect_count_history_view.sql` |
| 설계 근거가 된 실측 | `data/recon-summary.md`                                 |
| API 호출 예시       | `docs/api/molit-trade.http`, `docs/api/molit-rent.http` |

<br/>

## 먼저 알아둘 용어 3개

| 용어   | 뜻                                                                                                                            |
| ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| 자연키 | 원본 데이터에 이미 들어 있는 값들을 조합해 만든 식별자. 이 API 는 거래 ID 를 주지 않으므로 컬럼 조합으로 거래를 구분해야 한다 |
| upsert | "있으면 고치고 없으면 넣는다". 같은 자연키가 이미 있으면 UPDATE, 없으면 INSERT                                                |
| 멱등   | 같은 작업을 몇 번 해도 결과가 같은 성질. 같은 달 데이터를 다시 받아 넣어도 행 수가 늘지 않아야 한다                           |

<br/>

## 이 스키마가 푸는 문제

거래를 신고할 기한이 30일이라, 지난달 거래가 이번 달에도 계속 들어온다. 그래서 **최근 3개월은 매달 다시 수집한다.**

문제는 원본 응답에 **거래를 식별하는 ID 가 없다**는 것이다. 어떤 행이 "이미 받아둔 그 거래"인지 알 방법이 없으면, 다시 받을 때마다 같은 거래가 새 행으로 쌓인다.

그래서 컬럼 몇 개를 묶어 자연키로 쓴다. 강남구 36개월치 전량으로 그 조합이 거래를 유일하게 구분하는지 확인했다.

|                            | 매매       | 전월세     |
| -------------------------- | ---------- | ---------- |
| 총 행 수                   | 10,741     | 1,130      |
| 서로 다른 자연키 개수      | 10,183     | 1,094      |
| 자연키가 겹쳐 합쳐지는 행  | 41         | 36         |
| 그중 진짜 다른 거래였던 것 | 6 (0.056%) | 1 (0.088%) |

<br/>

## 테이블 13개와 관계

```
                  수집 배치 (Python)
                         |
         +---------------+------------------+
         v                                  v
    +---------+                        +---------+
    |  trade  |  <-- aptSeq 로 조인 -->  |  rent   |
    |  매매    |                        |  전월세   |
    +---------+                        +---------+
         |                                  |
         +----- 값이 바뀌면 트리거 발동 ----------+
                         |
                         v
                +-----------------+
                | deal_change_log |   정정, 해제 이력만 기록
                +-----------------+
                         ^
                      run_id
                         |
                +-----------------+
                |   collect_run   |   수집 작업 자체를 기록
                +-----------------+
```

| 테이블            | 한 행이 뜻하는 것               | 다시 수집하면              |
| ----------------- | ------------------------------- | -------------------------- |
| `trade`           | 매매 거래 1건의 **현재 상태**   | 같은 거래는 그 행을 고침   |
| `rent`            | 전월세 계약 1건의 **현재 상태** | 같은 계약은 그 행을 고침   |
| `complex`         | 단지 1개                         | 같은 단지는 그 행을 고침   |
| `reb_complex`     | 단지 명부의 단지 1개              | 같은 명부 번호는 그 행을 고침 |
| `complex_area`    | 단지의 실거래 면적 1개           | 같은 단지와 면적은 그 행을 고침 |
| `deal_change_log` | 값이 바뀐 순간 1회              | 안 바뀌면 아무것도 안 쌓임 |
| `collect_run`     | 수집 시도 1회                   | 덮어쓰지 않고 계속 쌓임    |
| `trade_group_stats` | 단지의 표시 그룹 1개 | 갱신 함수가 전체 교체 |
| `trade_complex_stats` | 단지의 매매 건수와 회전율 재료 | 갱신 함수가 전체 교체 |
| `rent_group_stats` | 단지의 표시그룹 1개의 전월세 파생값 | 갱신 함수가 전체 교체 |
| `place` | 역 1개(노선마다 따로) 또는 초등학교 1개 | 적재 스크립트가 달라진 행만 고침 |
| `complex_nearest` | 좌표가 있는 단지 1개의 가장 가까운 역과 초등학교 | 갱신 함수가 달라진 행만 고침 |

`collect_count_history`는 `collect_run`에서 첫 관측과 건수 변화 시점을 읽는 뷰다. 별도로 저장하지 않는다. `group_jeonse_ratio_view`는 매매와 전월세 파생값 표를 이어 전세가율을 내는 뷰다.

### 매매와 전월세를 한 테이블로 합치지 않은 이유

응답 필드가 서로 다르다.

- 전월세에는 해제(`cdealType`), 직거래(`dealingGbn`) 필드가 **아예 없다**
- 전월세에는 법정동 코드(`umdCd`)가 없다
- 전월세 도로명은 `"삼성로 212"`처럼 **번지가 이미 붙어서 온다.** 매매식으로 도로명 + 번지를 조립하면 `"삼성로 212 212"` 가 된다

합치면 절반이 빈 칸인 컬럼이 생기고, 무엇보다 서로 다른 파싱 규칙이 한 코드에 섞인다.

### 두 테이블을 잇는 키는 `aptSeq`

같은 단지의 매매와 전월세를 연결할 때는 `apt_seq` 를 쓴다. 양쪽 응답 모두 이 값을 주고, 강남구 실측에서 빠진 행이 0건이었다.

K-apt 관리정보의 연결은 `complex` 에, 단지 명부 속성은 `reb_complex` 에, 공시가격 면적 명부와 거래 면적의 대응은 `complex_area` 에 둔다. K-apt 쪽에는 `aptSeq` 가 없어서 도로명 조인 키로 연결한 결과를 저장한다. K-apt 연결에는 단지명이나 지번을 조인 키로 쓰지 않는다. 단지 명부 연결은 도로명으로 정해지지 않을 때에만 단지명과 면적을 함께 본다 (`complex` 절의 표).

<br/>

## 자연키

```
trade  (apt_seq, deal_date, exclu_use_ar, floor, deal_amount)
rent   (apt_seq, deal_date, exclu_use_ar, floor, deposit, monthly_rent)
```

### 넣지 않은 컬럼과 이유

핵심 기준은 **"거래가 살아있는 동안 값이 변하지 않는가"** 다.

| 컬럼                              | 왜 뺐나                                         | 실제로 채워진 비율 |
| --------------------------------- | ----------------------------------------------- | ------------------ |
| `rgst_date` (등기일)              | 계약하고 몇 달 뒤에 채워진다                    | 86.5%              |
| `apt_dong` (동)                   | 해제 행에서는 비어 있고, 시간이 지나며 채워진다 | 78.9%              |
| `cdeal_type` / `cdeal_day` (해제) | 해제될 때 새로 생긴다                           | 6.5%               |

이런 칸을 키에 넣으면 두 가지가 동시에 망가진다.

1. 같은 거래인데 정상 행과 해제 행의 키가 달라져서 하나로 못 합친다
2. **등기가 완료된 날, 이미 있던 거래가 새 행으로 또 들어온다.** 매달 다시 수집하는 구조에서 이건 치명적이다

### 대신 감수한 것 - 트레이드오프

자연키가 같은 진짜 별개 거래 6건(0.056%)이 1행으로 합쳐진다. 예를 들어 `럭키(963)` 아파트에서 2024-07-06 에 84.97제곱미터 6층이 195,000만원에 두 건 거래됐는데, 하나는 101동 하나는 102동이다.

`apt_dong` 을 키에 넣으면 이 2건은 살릴 수 있지만, 위 2번 때문에 전체가 무너진다. **0.056% 를 잃고 멱등성을 지키는 쪽**을 택했다.

<br/>

## 테이블 정의

### trade

| 컬럼                                                              | 타입           | 비고                                           |
| ----------------------------------------------------------------- | -------------- | ---------------------------------------------- |
| `id`                                                              | `bigint`       | PK                                             |
| `apt_seq`                                                         | `text`         | **자연키.** `11680-344`                        |
| `deal_date`                                                       | `date`         | **자연키.** 연/월/일 3칸을 합친 것             |
| `exclu_use_ar`                                                    | `numeric(9,4)` | **자연키.** 전용면적. 소수 4자리까지           |
| `floor`                                                           | `smallint`     | **자연키.** 실측 1~68층                        |
| `deal_amount`                                                     | `integer`      | **자연키.** 만원 단위                          |
| `trade_count`                                                     | `smallint`     | 이 키가 나타내는 거래 건수 (아래 설명)         |
| `ambiguous_cancel`                                                | `boolean`      | 어느 거래가 해제됐는지 알 수 없는 경우 표시    |
| `deal_ym`                                                         | `text`         | `deal_date` 에서 자동 계산. `202607`           |
| `is_current`                                                      | `boolean`      | 최근 응답에 다시 나왔는지                      |
| `sgg_cd`                                                          | `text`         | 시군구 코드. 숫자 5자리                        |
| `umd_cd` `umd_nm`                                                 | `text`         | 법정동. 코드는 매매에만 있음                   |
| `apt_nm` `apt_dong`                                               | `text`         | 단지명 / 동                                    |
| `build_year`                                                      | `smallint`     | 준공년도                                       |
| `jibun` `road_nm` `road_nm_bonbun` `road_nm_bubun`                | `text`         | 주소. 원문 그대로 (번호 앞의 0 포함)           |
| `dealing_gbn`                                                     | `text`         | `중개거래` / `직거래`                          |
| `cdeal_type`                                                      | `text`         | `O` 면 해제. 아니면 NULL                       |
| `cdeal_day` `rgst_date`                                           | `date`         | 해제일 / 등기일                                |
| `sler_gbn` `buyer_gbn` `estate_agent_sgg_nm` `land_leasehold_gbn` | `text`         | 매도/매수 구분, 중개사 소재지, 토지임대부 여부 |
| `first_seen_at` `last_seen_at`                                    | `timestamptz`  | 처음 본 시각 / 마지막으로 본 시각              |

#### `trade_count` 계산 규칙

자연키가 같은 행이 2개 오면 DB 에는 1행만 남는다. 그런데 그게 진짜 2건의 거래일 수도 있다. 그래서 건수를 따로 센다.

```
거래 건수를 셀 때는 count(*) 가 아니라 sum(trade_count) 를 쓴다
```

원본에 거래 ID 가 없어서 확정할 수 없고, 아래 규칙으로 **추정**한다.

| 같은 자연키로 묶인 원본 행  | `trade_count` | `cdeal_type` | `ambiguous_cancel` | 의미                                  |
| --------------------------- | ------------- | ------------ | ------------------ | ------------------------------------- |
| 정상 1건                    | 1             | NULL         | false              | 보통의 거래                           |
| 정상 n건 (n >= 2)           | n             | NULL         | false              | 같은 날 같은 층 같은 금액의 별개 거래 |
| 정상 0 + 해제 1건           | 1             | `O`          | false              | 해제 통지만 도착                      |
| 정상 0 + 해제 n건           | 1             | `O`          | false              | 같은 해제가 중복 통지됨               |
| 정상 1 + 해제 있음          | 1             | `O`          | false              | 그 거래가 해제됨                      |
| 정상 n (n >= 2) + 해제 있음 | n             | `O`          | **true**           | 어느 거래가 해제됐는지 모름           |

두 가지를 함께 봐야 한다.

- **해제 행은 거래가 아니라 상태 통지라서 세지 않는다.** 다만 해제 통지가 왔다는 것은 해제할 거래가 있었다는 뜻이므로, 정상 행이 하나도 없어도 거래는 1건으로 본다
- **병합 결과는 "해제 행"이 아니라 "정상 행에 해제 도장을 찍은 것"이다.** 해제 행에는 동과 등기일이 비어 있어서, 그쪽만 남기면 단지 상세 화면에 거래를 보여줄 수 없다

#### `is_current` 마킹 규칙

금액이 자연키에 들어 있어서 **신고 금액이 정정되면 같은 거래가 새 행으로 들어오고, 옛 행은 그대로 남는다.** 변경 이력 트리거는 UPDATE 만 잡으므로 이 경우를 못 본다. 그냥 두면 정정 전 금액이 최저가와 최고가를 흔든다.

| 항목            | 내용                                                                       |
| --------------- | -------------------------------------------------------------------------- |
| 언제 표시하나   | 어떤 (구, 계약월) 을 성공적으로 수집한 직후                                |
| 무엇을 표시하나 | 그 (구, 계약월) 에 속하면서 `last_seen_at` 이 이번 수집 시각보다 이전인 행 |
| 어떻게 하나     | 지우지 않고 `is_current = false` 로만 표시                                 |
| 되돌리기        | 다음 회차 응답에 다시 나타나면 upsert 가 `true` 로 되돌린다                |

**삭제가 아니라 표시인 이유**는 이 UPDATE 가 트리거를 타기 때문이다. "무엇이 언제 사라졌는지"가 `deal_change_log` 에 자동으로 쌓인다. 지워버리면 정정 이력 보존이라는 목표 자체가 성립하지 않는다.

```
시세, 판정 계산에는 항상 where is_current 를 붙인다. 예외 없다
```

한계가 하나 있다. 최근 3개월만 다시 수집하므로 **그보다 오래된 구간에서 일어난 정정과 해제는 반영되지 않는다.**

**인덱스 3개**

| 이름                 | 컬럼                        | 용도                                        |
| -------------------- | --------------------------- | ------------------------------------------- |
| `trade_natural_key`  | 자연키 5칸                  | unique. upsert 가 "같은 행"을 판단하는 기준 |
| `trade_sgg_ym_idx`   | `(sgg_cd, deal_ym)`         | 구/월 단위 집계                             |
| `trade_apt_date_idx` | `(apt_seq, deal_date desc)` | 단지 상세 화면                              |

검색 화면 쿼리가 정해지기 전에는 인덱스를 늘리지 않는다. 인덱스는 조회를 빠르게 하는 대신 쓰기를 느리게 하므로, 쓸지 안 쓸지 모르는 인덱스는 비용만 낸다.

### trade_group_stats

시세 판정용 매매 파생값이다. 현재 행(`is_current = true`)이 하나 이상 있는 `(apt_seq, group_id)`를 저장한다. 창 안 유효 거래가 없어도 행을 남긴다. 그룹 없는 거래는 이 표에서 빠진다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `apt_seq` | `text` | PK 일부. `complex(apt_seq)` 참조 |
| `group_id` | `text` | PK 일부. 표시 그룹 식별자 |
| `group_label` | `integer` | 표시용 라벨. 그룹 안 라벨 충돌이면 갱신 전체 실패 |
| `valid_count` | `integer` | 창 안 유효 `sum(trade_count)`. 0 이상 |
| `min_price` `max_price` | `integer` | 창 안 유효 최저가, 최고가. 만원 |
| `ratio_base_price` | `numeric` | 전세가율 분모 전용. `sum(deal_amount::numeric * trade_count) / nullif(sum(trade_count), 0)`. 창 안 유효만, 반올림 없음 |
| `excluded_ambiguous` | `integer` | 창 안 '해제 불분명'의 `sum(trade_count)` |
| `excluded_cancel` | `integer` | 창 안 '해제'의 `sum(trade_count)` |
| `excluded_direct` | `integer` | 창 안 '직거래'의 `sum(trade_count)` |
| `last_valid_ym` | `text` | 전 기간 유효 거래의 마지막 계약월. 없으면 NULL |
| `window_start_ym` `window_end_ym` | `text` | 숫자 6자리 계약월. 현재 KST(한국 표준시) 달의 지난달에서 끝나는 12개월. 수집이 이번 달 계약분을 받지 않기 때문 |
| `refreshed_at` | `timestamptz` | 파생값 계산 시각 |

유효 건수 0일 때에만 세 가격이 모두 NULL이다. 최저가는 최고가 이하여야 하고, 제외 건수는 각각 0 이상이다. 검색용 인덱스는 `trade_group_stats_min_price_idx (min_price)`다. 면적 칸은 두지 않는다.

#### 유효 거래 판정 규칙

`public.trade_stat_reason(p_is_current boolean, p_ambiguous_cancel boolean, p_cdeal_type text, p_dealing_gbn text)`가 다음 순서에서 처음 맞는 문자열 하나를 반환한다. SQL 불변 함수로 판정을 한 곳에 둔다.

| 순서 | 반환 문자열 | 실제 거래 칸의 조건 |
| --- | --- | --- |
| 1 | `정정됨` | `is_current = false` |
| 2 | `해제 불분명` | `ambiguous_cancel = true` |
| 3 | `해제` | `cdeal_type is not null` |
| 4 | `직거래` | `dealing_gbn = '직거래'`. NULL은 해당 없음 |
| 5 | `유효` | 위 조건에 해당 없음 |

거래 건수는 `count(*)`가 아닌 `sum(trade_count)`다. `scripts/coverage.py`와 같은 유효 집합이 되는 것은 수집기 불변식(`ambiguous_cancel = true`이면 `cdeal_type = 'O'`) 아래에서만 성립한다. `(true, true, NULL, '중개거래')`는 여기서는 '해제 불분명', coverage에서는 유효이므로 불변식 위반 행 수를 따로 확인한다.

### trade_complex_stats

`complex`의 모든 단지를 저장한다. 회전율 나눗셈과 반올림은 앱 레이어가 맡는다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `apt_seq` | `text` | PK. `complex(apt_seq)` 참조 |
| `valid_count` | `integer` | 그룹 유무와 무관한 창 안 단지 전체 유효 `sum(trade_count)`. 0 이상 |
| `ungrouped_valid_count` | `integer` | 위 건수 중 그룹 없는 거래. 면적 행 없는 거래도 포함. 0 이상, 전체 유효 건수 이하 |
| `households` | `integer` | `complex_registry_view.households` |
| `approval_date` | `date` | `complex_registry_view.approval_date` |
| `turnover_exclusion` | `text` | `명부 공유`, `세대수 없음`, `사용승인일 없음`, `준공 2년 미만` 또는 NULL |
| `window_start_ym` `window_end_ym` | `text` | 그룹 표와 같은 숫자 6자리 계약월 |
| `refreshed_at` | `timestamptz` | 그룹 표와 같은 파생값 계산 시각 |

회전율 제외 사유는 명부 공유(`reb_shared_count > 1`), 세대수 없음, 사용승인일 없음, 준공 2년 미만 순서에서 처음 해당하는 값이다. 준공 2년 미만은 `approval_date + interval '2 years' > 창 끝 다음 달 1일`이다. 제외 사유가 NULL이면 세대수와 사용승인일이 모두 있어야 한다.

#### 갱신과 읽는 쪽 계약

갱신 명령은 `python3 scripts/refresh_stats.py`다. 환경변수 `SUPABASE_URL`(없으면 `NEXT_PUBLIC_SUPABASE_URL`)과 `SUPABASE_SERVICE_ROLE_KEY`로 DB 함수 원격 호출(RPC) `public.refresh_trade_stats()`와 `public.refresh_rent_stats()`를 차례로 한번씩 호출하며 재시도하지 않는다. 앞의 것이 실패하면 뒤의 것은 부르지 않는다. 수집 단계가 종료 코드 0일 때만 호출한다.

갱신 함수는 두 결과 표를 EXCLUSIVE 모드로 잠가 동시 갱신을 직렬화하고, DELETE 후 두 INSERT와 요약을 SQL 문장 하나에서 계산한다. 읽기는 계속 가능하며, 실패하면 이전 값이 남는다. `complex`에 없는 단지의 거래는 저장하지 않고 반환값 `trades_without_complex`에 `sum(trade_count)`로 집계한다. 반환값은 `window_start_ym`, `window_end_ym`, `refreshed_at`, `group_rows`, `complex_rows`, `valid_count`, `ungrouped_valid_count`, `trades_without_complex`다.

`refreshed_at`은 파생값 계산 시각이다. 원장을 확인한 시각과 수집 성공 여부는 `collect_run`에서 읽는다. 읽는 쪽은 다음 세 상태를 구분한다.

| 상태 | 조건 |
| --- | --- |
| 현재 값 | `window_end_ym`이 현재 KST 달의 지난달과 같음 |
| 오래된 값 | `window_end_ym`이 현재 KST 달의 지난달과 다름 |
| 미계산 | 표가 비어 있음 |

최근 3개월 밖 해제가 원장에 자동 반영되지 않는 제한은 아래 "알려진 한계"의 "오래된 구간의 정정, 해제"와 같다.

### rent

매매와 겹치는 컬럼은 생략하고 다른 것만 적는다.

| 컬럼                             | 타입      | 비고                                                            |
| -------------------------------- | --------- | --------------------------------------------------------------- |
| `deposit`                        | `integer` | **자연키.** 보증금. 만원                                        |
| `monthly_rent`                   | `integer` | **자연키.** 월세. 만원. **전세는 빈 값이 아니라 `0` 으로 온다** |
| `contract_type`                  | `text`    | `신규` / `갱신` / 빈 값                                         |
| `contract_term`                  | `text`    | `26.08~28.08` 원문 그대로                                       |
| `pre_deposit` `pre_monthly_rent` | `integer` | 종전 보증금/월세. 역전세 계산에 쓴다                            |
| `use_rr_right`                   | `text`    | 갱신요구권 사용 여부                                            |
| `road_nm_full`                   | `text`    | `삼성로 212`. **번지가 이미 포함**                              |

**일부러 만들지 않은 컬럼**

| 컬럼             | 이유                                   |
| ---------------- | -------------------------------------- |
| `umd_cd`         | 전월세 응답에 없다                     |
| 해제/직거래 관련 | 필드 자체가 없다                       |
| `is_jeonse`      | `monthly_rent = 0` 과 같은 말이라 중복 |

### rent_group_stats

전월세 파생값이다. 창 안에 현재 행인 전월세가 하나 이상 있는 `(apt_seq, group_id)`를 저장한다. 창은 매매 파생값과 같은 식으로 계산한다. `complex`에 없는 단지와 그룹이 없는 면적의 전월세는 저장하지 않고 갱신 함수의 반환값에 건수만 싣는다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `apt_seq` | `text` | PK 일부. `complex(apt_seq)` 참조 |
| `group_id` | `text` | PK 일부. 표시그룹 식별자 |
| `jeonse_count` | `integer` | 창 안 순수전세(`monthly_rent = 0`)의 `sum(trade_count)` |
| `ratio_base_deposit` | `numeric` | 전세가율 분자 전용. 순수전세 보증금의 건수 가중 평균. 만원, 반올림 없음. 0건이면 NULL |
| `renewal_count` | `integer` | 갱신계약 재료의 수. 조건은 아래 |
| `renewal_pre_deposit_avg` | `numeric` | 그 계약들의 종전 보증금 평균. 만원. 0건이면 NULL |
| `renewal_deposit_avg` | `numeric` | 그 계약들의 지금 보증금 평균. 만원. 0건이면 NULL |
| `window_start_ym` `window_end_ym` | `text` | 숫자 6자리 계약월 |
| `refreshed_at` | `timestamptz` | 파생값 계산 시각 |

갱신계약 재료는 `contract_type = '갱신'`, `monthly_rent = 0`, `pre_deposit > 0`, `coalesce(pre_monthly_rent, 0) = 0`, `trade_count = 1`을 모두 채우는 행이다.

- 종전 월세가 0인 계약은 원본의 `preMonthlyRent`가 빈 값으로 온다. DB에는 NULL이라 `pre_monthly_rent = 0`으로만 비교하면 거의 전부 빠진다
- `trade_count = 1`만 쓰는 것은 종전 값이 자연키 밖이기 때문이다. 여러 계약이 한 행으로 합쳐질 때 종전 값이 서로 다르면 그 칸이 NULL이 되고, 이 NULL은 빈 값에서 온 NULL과 구별되지 않는다

읽는 쪽은 매매 파생값과 같은 세 상태를 구분한다. 그룹의 행이 없으면 창 안에 전월세가 없다는 뜻이고, 표 전체가 비었으면 미계산이다.

### group_jeonse_ratio_view (뷰)

`trade_group_stats`의 그룹마다 창이 같은 `rent_group_stats` 행을 이어 전세가율을 낸다. 비율을 저장하지 않는 것은 두 표가 따로 갱신되기 때문이다.

| 컬럼 | 비고 |
| --- | --- |
| `apt_seq` `group_id` | 매매 파생값 표의 키 |
| `jeonse_ratio` | `ratio_base_deposit / ratio_base_price`. 반올림 없음. 순수전세나 유효 매매가 없으면 NULL |
| `jeonse_count` | 전월세 쪽 건수. 전월세 행이 없거나 두 표의 창이 다르면 NULL |
| `trade_valid_count` | 매매 쪽 유효 건수 |
| `window_start_ym` `window_end_ym` | 매매 쪽 창 |
| `trade_refreshed_at` `rent_refreshed_at` | 두 표의 계산 시각. 같은 창 안에서도 서로 다를 수 있다 |

매매 파생값 행이 없는 그룹은 이 뷰에 없다. 판정 라벨이나 임계값은 붙이지 않는다. 비율이 1을 넘는 그룹도 값 그대로 나온다.

### search_group_view (뷰)

검색 목록의 한 줄이다. `complex`에서 출발해 `complex_area`의 표시그룹, `trade_group_stats`, `trade_complex_stats`를 차례로 왼쪽 조인한다. 단지의 표시그룹마다 한 행이고, 표시그룹이 없는 단지는 `group_id`가 NULL인 한 행으로 남는다. 저장하지 않는 뷰이며 `security_invoker`로 바탕 표의 권한을 따른다.

| 컬럼 | 비고 |
| --- | --- |
| `apt_seq` `apt_nm` `sgg_cd` | `complex`의 값. `sgg_cd`는 그 단지의 거래가 가장 많이 조회된 구 |
| `group_id` `group_label` | 표시그룹. 없는 단지는 NULL |
| `min_area` `max_area` | 표시그룹에 속한 전용면적의 최솟값과 최댓값 |
| `valid_count` `min_price` `max_price` `last_valid_ym` `excluded_direct` | `trade_group_stats`의 값 |
| `ungrouped_valid_count` `window_end_ym` | `trade_complex_stats`의 값 |

읽는 쪽은 다음을 구분한다.

| 값 | 뜻 |
| --- | --- |
| `valid_count`가 1 이상 | 창 안에 유효 거래가 있고 가격이 있음 |
| `valid_count`가 0 | 창 안에 유효 거래가 없음. `last_valid_ym`이 있으면 그 달이 마지막 거래 |
| `valid_count`가 NULL | 통계 행이 없음. 표시그룹이 없는 단지, 현재 거래가 하나도 없는 그룹, 통계 갱신 뒤에 생긴 그룹이 여기에 든다. 이 값만으로 셋을 가릴 수 없다 |
| `window_end_ym`이 NULL | 그 단지의 통계를 아직 계산하지 않음 |

`min_price`는 표시그룹 전체의 최저가다. 면적 구간으로 걸러도 그 구간에 속한 면적만의 가격이 되지 않는다. 표시그룹의 모수는 통계 갱신 함수와 같이 `complex_area`의 모든 행이며 잔존 행을 따로 빼지 않는다.

### complex

화면이 읽는 단지 마스터다. 한 행은 `apt_seq` 로 식별되는 단지 하나를 뜻한다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `apt_seq` | `text` | PK. `trade` / `rent` 의 `apt_seq` 와 같은 값 |
| `sgg_cd` | `text` | 이 단지의 거래가 가장 많이 조회된 구. 단지가 속한 구라는 뜻은 아님 |
| `apt_nm` | `text` | 사람에게 보여 주는 단지명. 조인 키가 아님 |
| `road_key` | `text` | K-apt 매칭에 사용한 도로명 조인 키. 없으면 NULL |
| `kapt_code` | `text` | K-apt 단지 코드. 없으면 NULL. 유일하지 않음 |
| `kapt_key` | `text` | 매칭 사전에 실제로 있던 키. 없으면 NULL |
| `match_source` | `text` | 어느 경로로 매칭됐는지. 없으면 NULL |
| `reb_complex_id` | `text` | `reb_complex(reb_complex_id)` 참조. N:1 허용, 삭제 제한. 미매칭이면 NULL |
| `reb_fail_reason` | `text` | 단지 명부 층 매칭 실패 사유. 매칭되면 NULL |
| `kapt_fail_reason` | `text` | K-apt 관리정보 층 매칭 실패 사유. 매칭되면 NULL |
| `lat` `lon` | `numeric(10,7)` | 단지 위치의 위도와 경도(WGS84). 좌표를 찾지 못하면 NULL |
| `coord_source` | `text` | 좌표를 가져온 곳. 지금은 `관리정보`(K-apt 관리정보 파일)뿐 |
| `first_seen_at` `last_seen_at` | `timestamptz` | 처음 본 시각 / 마지막으로 본 시각 |

`kapt_code`, `kapt_key`, `match_source` 는 셋이 모두 채워지거나 모두 NULL 이어야 한다. `road_key` 를 포함한 nullable 문자열에는 빈 문자열을 저장하지 않는다.

`reb_complex_id` 에 참조 조회와 명부 공유 집계를 위한 인덱스가 있다. DB는 각 층의 번호와 실패 사유가 동시에 채워지는 것을 막는다. 기존 행의 확장 적용을 위해 둘 다 NULL은 허용하며, 적재기가 이번 입력 키에서 층별로 번호와 사유 중 정확히 하나가 있는지 사전 검사한다. 실패 사유는 `data/matching-failures.csv`에서 읽고 해소되면 NULL로 덮어쓴다. 사유 값 목록은 DB 제약이 아니라 적재기가 검사한다.

단지 명부 층은 아래 순서로 붙인다. 단계마다 조건을 채우는 명부 행이 정확히 하나일 때만 붙이고, 아니면 사유를 남긴다. 붙은 출처는 `data/complex-crosswalk.csv`의 `reb_match_source`에 남는다 (DB에는 싣지 않는다).

| 순서 | 대상 | 조건 | `reb_match_source` |
| --- | --- | --- | --- |
| 1 | 전체 | 대표 거래행의 도로명 키와 같은 구의 명부 도로명주소가 하나로 일치 | `원문 일치` |
| 2 | 같은 주소의 후보가 2개 이상 | 후보 가운데 명부의 공시가격 단지명이 실거래 단지명과 글자 그대로 같은 것이 하나 | `같은 주소 후보 중 이름 일치` |
| 3 | 2에서 이름이 같은 후보가 없음 | 후보 가운데 그 단지의 거래 면적을 전부 담는 것이 하나 | `같은 주소 후보 중 면적 포함` |
| 4 | 한 명부 번호에 여러 단지가 붙음 | 그중 이름이 같은 단지가 하나면 나머지를 뗌 | (사유 `명부 행이 다른 단지와 이름 일치`) |
| 5 | 후보가 없거나 4에서 떼인 단지 | 같은 구에서 이름이 같은 명부 행이 하나이고, 아직 아무도 쓰지 않고, 거래 면적을 전부 담음 | `같은 구 이름 일치와 면적 포함` |

"거래 면적을 전부 담는다"는 그 단지의 매매와 전월세 면적마다 0.5㎡ 이내의 명부 면적이 있다는 뜻이다. 이름은 정규화하지 않는다. `reb_fail_reason` 값은 `후보 없음`, `후보 2개 이상(모호)`, `도로명 키 생성 불가`, `명부 행이 다른 단지와 이름 일치` 가운데 하나다.

좌표 세 칸은 `python3 scripts/coords.py`만 쓴다. 단지 마스터 적재는 이 칸을 보내지 않으므로 값이 그대로 남는다. 세 칸은 전부 채워지거나 전부 NULL이고, 위도는 33부터 39, 경도는 124부터 132 사이여야 한다. 이 범위 덕분에 위도와 경도를 바꿔 넣은 값은 저장되지 않는다.

좌표는 `data/seoul-apt-info.csv`에서 가져온다(`좌표X`가 경도, `좌표Y`가 위도). `kapt_code`를 한 단지만 쓸 때에만 넣는다. 여러 단지가 같은 코드를 쓰면 떨어져 있는 단지들이 같은 좌표로 저장되므로 넣지 않는다. 스크립트는 DB의 값과 다른 단지만 고치기 때문에 다시 돌려도 결과가 같다. `--dry-run`을 붙이면 고칠 건수만 출력한다.

### reb_complex

`data/reb-complex-seoul-apt.csv` 단지 명부의 전체 행을 저장한다. 명부 번호는 앞뒤 공백을 제거한 14자리 숫자 문자열이다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `reb_complex_id` | `text` | PK. 단지 명부 번호 |
| `households` | `integer` | 명부 한 단지의 총 세대수. 이 번호를 가리키는 단지가 여럿일 수 있다. 양의 정수가 아니면 NULL |
| `approval_date` | `date` | 명부 사용승인일. 엄격한 `YYYY-MM-DD` 날짜가 아니면 NULL |
| `first_seen_at` `last_seen_at` | `timestamptz` | 처음 본 시각 / 마지막으로 본 시각 |

여러 `apt_seq`가 하나의 명부 번호를 공유할 수 있으므로 총 세대수를 `complex`에 복사하지 않는다. 명부를 읽을 때 세대수와 사용승인일의 NULL 변환 수를 출력한다. RLS를 켜고 anon/authenticated에는 SELECT만, service_role에는 SELECT/INSERT/UPDATE만 부여한다.

### complex_area

단지의 매매와 전월세에 나온 실거래 전용면적과 공시가격 면적 명부 그룹의 대응이다. 한 행은 `(apt_seq, exclu_use_ar)` 하나를 뜻한다. `data/complex-area.csv`의 `kapt_code`, `kapt_area`, `households`는 기존 칸 이름을 유지하지만 공시가격 면적 명부 기준이다. CSV의 `kapt_code`는 DB 면적 행에 저장하지 않는다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `apt_seq` | `text` | PK 첫 칸. `complex(apt_seq)` 를 참조하며 삭제는 제한 |
| `exclu_use_ar` | `numeric(9,4)` | PK 둘째 칸. 실거래 전용면적 |
| `area_status` | `text` | `면적 매칭`, `면적 ±0.5㎡ 밖`, `면적 동점(모호)`, `면적 명부 없음` 또는 이전 상태 `K-apt 면적정보 없음` |
| `kapt_area` | `numeric(9,4)` | 할당된 공시가격 면적 명부 면적. 매칭되지 않았으면 NULL |
| `households` | `integer` | 공시가격 면적 명부의 해당 면적 세대수. 없으면 NULL. 명부 단지 전체 세대수와 다름 |
| `group_id` | `text` | 그룹 안의 최소 면적 문자열. `±0.5㎡ 밖`, `동점(모호)`, `면적 명부 없음`이면 NULL |
| `group_label` | `integer` | 화면 표시용 정수 라벨. 계산에는 사용하지 않음 |
| `group_areas` | `text` | 그룹 구성 면적을 오름차순 `\|` 로 연결한 문자열 |
| `first_seen_at` `last_seen_at` | `timestamptz` | 처음 본 시각 / 마지막으로 본 시각 |

면적과 세대수는 함께 채워지고, 그룹 칸 3개도 함께 채워지거나 함께 NULL 이어야 한다. 면적, 세대수, 그룹 라벨은 값이 있으면 0보다 커야 한다.

`complex_area.households`는 공시가격 명부 면적 하나의 세대수다. 같은 `group_id`에 묶인 여러 실거래 면적 행이 같은 값을 반복할 수 있다. 예를 들어 `11350-37`의 84.2㎡와 84.38㎡ 두 행의 세대수는 각각 50이다. 단지 합계를 낼 때 이 행들의 세대수를 그대로 더하지 않는다.

PK의 선두 칸이 `apt_seq` 이므로 별도 `apt_seq` 인덱스는 만들지 않았다.

### 세대수를 읽는 뷰

앱(`src/lib/data/`)은 세대수를 아래 두 뷰에서만 읽는다. 바탕 테이블의 `households`를 거래 단지에 붙여 읽지 않는다. 뷰의 PK로 바탕 테이블과 1:1 조인해 다른 단지/면적 속성을 읽는다.

두 뷰의 `reb_shared_count`는 잔존 행을 포함한 DB의 `complex` 전체에서 같은 `reb_complex_id`를 가진 행 수다. 명부 번호가 NULL이면 공유 수도 NULL이다. 공유 수가 1일 때만 세대수를 내며, 다른 단지와 명부 번호를 공유하거나 번호가 없으면 세대수는 NULL이다. 바탕 테이블의 원천 세대수는 보존한다.

`complex_registry_view`는 `complex` 한 행당 한 행이다.

| 칸 | 타입 | 값 |
| --- | --- | --- |
| `apt_seq` | `text` | 거래 단지 PK |
| `reb_complex_id` | `text` | 단지 명부 번호. 없으면 NULL |
| `reb_shared_count` | `bigint` | 같은 명부 번호를 가진 단지 수. 번호가 없으면 NULL |
| `households` | `integer` | 공유 수가 1일 때만 `reb_complex.households`. 그 밖에는 NULL |
| `approval_date` | `date` | 명부 사용승인일. 공유 여부와 무관하게 유지. 번호가 없으면 NULL |

`complex_area_registry_view`는 `complex_area` 한 행당 한 행이다.

| 칸 | 타입 | 값 |
| --- | --- | --- |
| `apt_seq` | `text` | 면적 PK 첫 칸 |
| `exclu_use_ar` | `numeric(9,4)` | 면적 PK 둘째 칸 |
| `group_id` | `text` | 바탕 면적 행의 표시 그룹 식별자 |
| `reb_shared_count` | `bigint` | 해당 거래 단지의 명부 공유 수. 번호가 없으면 NULL |
| `households` | `integer` | 공유 수가 1일 때만 `complex_area.households`. 그 밖에는 NULL |

두 뷰 모두 `security_invoker = true`로 호출자 기준의 바탕 테이블 권한과 RLS를 따른다. anon/authenticated/service_role에는 SELECT만 부여한다.

### 현재 대응표 밖의 잔존 행

적재가 성공한 뒤 `complex`, `complex_area`에서 `last_seen_at`이 마지막 적재 시각보다 이른 행은 현재 대응표 밖의 잔존 행이다. 번호와 실패 사유가 모두 NULL인 잔존 행은 매칭 성공이 아니라 이번 적재에서 판정되지 않았음을 뜻한다. 화면에서는 정보 미확인으로 읽는다. 잔존 행의 면적 값은 옛 출처인 K-apt 기준일 수 있다.

적재기는 이번 입력 키에 대해서만 층별 번호/사유 불변식을 검사한다. 잔존 행은 삭제하거나 사유를 채우지 않고, `DB 에만 있는 행` 수와 정렬된 `DB 에만 있는 키`를 별도로 출력한다. 단지 키 줄에는 `reb_complex_id=<값 또는 빈칸>`도 포함해 명부 번호를 가진 잔존 단지를 식별한다. 잔존 행은 적재 실패가 아니다. 적재 도중 실패한 실행의 시각은 이 판정의 기준으로 사용하지 않는다.

### collect_run

**수집 작업 일지다.** 실거래 데이터가 아니라 "어느 구의 어느 달을 언제 어떻게 수집했나"를 적는다.

| 질문            | 컬럼                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------- |
| 무엇을 수집했나 | `kind` (`trade`/`rent`), `lawd_cd`, `deal_ym`                                             |
| 어떻게 끝났나   | `status` (`running`/`ok`/`error`), `started_at`, `finished_at`, `error_code`, `error_msg` |
| 얼마나 받았나   | `total_count`, `fetched_rows`, `page_count`                                               |
| 무엇이 바뀌었나 | `inserted_count`, `updated_count`, `unchanged_count`                                      |

**왜 필요한가**

- **이어하기.** 25구 x 36개월 = 900번 호출인데, 중간에 끊기면 어디까지 했는지 알아야 한다. 배치는 GitHub Actions 에서 도는데 매번 새 컴퓨터가 만들어지므로 파일로 남길 수 없다
- **멱등성 확인.** 같은 구간을 두 번째 수집하면 `inserted 0 / updated 0` 이 나와야 정상이다. 이 숫자가 없으면 "안 늘어났다"를 확인할 방법이 없다
- **신고 유입 관측.** 같은 달인데 회차마다 `total_count` 가 늘어난다. 덮어쓰면 이 변화가 사라져서 "최근 몇 개월을 다시 받아야 하나"를 판단할 재료가 없어진다

**`running` 은 기록이지 잠금이 아니다.** 처음엔 "같은 구간에 `running` 이 하나만 있게 하면 중복 실행이 막히겠다"고 생각했는데, 이게 모순이다.

| 원하는 것                        | 크래시 후 `running` 행이 |
| -------------------------------- | ------------------------ |
| 기록: 여기서 죽었다는 증거       | 남아 있어야 함           |
| 잠금: 다음 시도가 들어올 수 있게 | 사라져야 함              |

잠금으로 쓰면 전원이 나간 뒤 남은 `running` 행이 그 구간의 재시도를 **영원히 막는다.** `try/finally` 로도 못 막는다.

**중복 실행 차단은 DB 가 아니라 GitHub Actions 가 맡는다.**

```yaml
concurrency:
  group: collect-${{ github.workflow }}
  cancel-in-progress: false
```

처음에는 Postgres 의 advisory lock 을 쓰려 했는데 이 구조에서는 쓸 수 없다.

- 수집기는 PostgREST 를 거쳐 DB 에 붙는다. **요청 하나가 곧 트랜잭션 하나**라 잠금이 응답과 동시에 풀린다. 수집 전체 구간을 덮지 못한다
- 세션 단위 잠금도 안 된다. PostgREST 는 접속을 돌려쓰기 때문에 어느 접속에 잠금이 걸릴지 모르고, 푸는 것도 보장되지 않는다

겹쳐 돌아도 데이터가 깨지지는 않는다. 자연키 upsert 라 결과가 같기 때문이다. 낭비되는 것은 API 호출 한도뿐이다. 그래서 차단은 실행을 관리하는 층에 두는 것이 맞다.

### collect_count_history (뷰)

`collect_run` 의 성공한 관측에서 같은 값의 반복을 접어 보여 주는 내부 운영 로그다. 원본 테이블, 컬럼, 인덱스는 추가하지 않는다.

| 컬럼 | 타입 | 출처와 의미 |
| --- | --- | --- |
| `kind` | `text` | `collect_run.kind`. `trade` / `rent` |
| `lawd_cd` | `text` | `collect_run.lawd_cd`. 5자리 구 코드 |
| `deal_ym` | `text` | `collect_run.deal_ym`. 6자리 계약월 |
| `started_at` | `timestamptz` | `collect_run.started_at`. 관측 시각 |
| `run_id` | `bigint` | `collect_run.id`. 관측한 수집 회차 |
| `total_count` | `integer` | `collect_run.total_count`. API 전체 건수, NULL 가능 |
| `prev_total_count` | `integer` | 같은 조합의 직전 성공 관측값, NULL 가능 |
| `is_first_observation` | `boolean` | 같은 조합의 첫 성공 관측인지 여부 |
| `valid_until` | `timestamptz` | 다음 변화점의 `started_at`. 마지막 구간은 NULL |

행을 고르는 순서는 다음과 같다.

1. `status = 'ok'` 만 관측으로 삼는다. `running` / `error` 는 제외한다.
2. `(kind, lawd_cd, deal_ym)` 별로 `(started_at, id)` 오름차순으로 정렬하고 `lag(total_count)` 로 직전 값을 구한다.
3. 첫 관측이거나 `total_count IS DISTINCT FROM prev_total_count` 인 행만 남긴다. 첫 값이 NULL 이어도 남고, NULL 과 0 은 다르다.
4. 남은 변화점에 `lead(started_at)` 을 적용해 `valid_until` 을 구한다. 반복 관측 시각은 구간의 끝이 아니다.

`prev_total_count IS NULL` 만으로 첫 관측을 판정하지 않는다. 직전 관측값 자체가 NULL 일 수 있기 때문이다.
구간 안의 관측 횟수는 `collect_run` 원본에서 센다. 조회 결과의 표시 순서는 호출 쿼리에서 `ORDER BY` 로 정한다.

`security_invoker = true` 로 조회한 역할의 원본 권한과 RLS 를 적용한다. 뷰에 RLS 정책을 만들지 않고, 같은 마이그레이션에서 `anon` / `authenticated` / `service_role` 권한을 회수한 뒤 `service_role` 에 SELECT 만 준다.

현재 로더는 빈 `totalCount` 를 0 으로 저장한다. 이 뷰는 저장된 값을 그대로 읽으므로 과거의 빈 응답을 NULL 로 복원하지 못한다. 파서의 NULL 보존은 다음 로더 작업에서 구현한다.

### deal_change_log

값이 실제로 바뀐 순간만 기록한다. `trade` 나 `rent` 가 UPDATE 될 때 트리거가 자동으로 넣는다.

| 컬럼                 | 비고                                         |
| -------------------- | -------------------------------------------- |
| `source_table`       | `trade` / `rent`                             |
| `trade_id` `rent_id` | 둘 중 정확히 하나만 채워진다 (CHECK 로 강제) |
| `run_id`             | 어느 수집 회차에서 바뀌었나                  |
| `changed_fields`     | 바뀐 컬럼 이름들. 이름순으로 고정            |
| `old_row`            | 바뀌기 전 행 전체                            |

**트리거 동작**

| 항목          | 내용                                                                          |
| ------------- | ----------------------------------------------------------------------------- |
| 시점          | UPDATE 이후에만. INSERT 는 기록 안 함 (최초 등장은 `first_seen_at` 이 답한다) |
| 비교 방식     | 바뀌기 전과 후를 컬럼별로 비교                                                |
| 비교에서 제외 | `first_seen_at`, `last_seen_at`                                               |
| 안 바뀌었으면 | 아무것도 안 넣는다                                                            |

**여기에 쌓이는 것과 안 쌓이는 것**

| 구분          | 무엇이 바뀔 때                            |
| ------------- | ----------------------------------------- |
| 쌓인다        | 해제 통지가 도착 (`cdeal_type` 이 채워짐) |
| 쌓인다        | 등기일, 동이 뒤늦게 채워짐                |
| 쌓인다        | 계약구분, 종전보증금이 뒤늦게 채워짐      |
| 쌓인다        | `is_current` 가 false 로 바뀜             |
| **안 쌓인다** | **금액 정정**                             |

금액이 자연키에 들어 있어서, 금액이 바뀌면 **다른 거래로 인식되어 새 행이 생긴다.** 그래서 변경 이력에 안 잡힌다.

금액을 자연키에서 빼는 방법도 검토했지만 실측이 부정했다. 금액만 다른 21개 그룹 안에 "정정된 것"과 "원래 다른 거래인 것"이 섞여 있고, 원본만으로는 구분할 수 없다. 예를 들어 `11680-4929` 의 2024-06-23 59.92제곱미터 16층은 198,000(120동)과 214,500(102동)으로 처음부터 다른 거래다.

대신 응답에서 사라진 옛 행을 지우지 않고 `is_current = false` 로 표시한다. 이 UPDATE 가 트리거를 타므로 **"이 거래가 응답에서 빠졌다"는 사실은 이력에 남는다.**

**원본을 지워도 이력은 안 지워진다.** FK 를 `on delete restrict` 로 걸었고, 수집 스크립트 계정에서 DELETE 권한 자체를 뺐다. "구간을 지우고 새로 넣자"는 흔한 로더 구현 한 줄이 정정 이력까지 날리는 걸 막기 위해서다. 원본 API 는 과거 상태를 돌려주지 않으므로 한 번 지우면 복구할 수 없다.

<br/>

### user_budget

사용자마다 한 행인 예산이다. 서버가 계산한 결과를 저장하고, 다시 계산하면 덮어쓴다. 이 스키마에서 사용자 데이터를 담는 표는 이것 하나다.

| 컬럼                 | 비고                                                                      |
| -------------------- | ------------------------------------------------------------------------- |
| `user_id`            | PK. `auth.users`의 id. 계정이 지워지면 행도 지워진다                      |
| `cash_manwon`        | 보유 현금 (만원)                                                          |
| `max_price_manwon`   | 검토 가능한 금액. `cash_manwon + loan_manwon`과 같아야 한다 (CHECK)       |
| `loan_manwon`        | 그 금액의 집을 살 때 빌리는 돈. 현금과 같은 범위(0 - 9999999)만 허용      |
| `binding_constraint` | 금액을 막는 대출 규제. `ltv` / `first_home_ltv` / `dsr` / `amount_cap`    |
| `as_of`              | 계산한 날 (KST)                                                           |

**넣지 않은 컬럼**

연소득, 기존 대출의 연간 원리금, 생애최초 여부는 칸이 없다. 계산하는 요청 안에서만 쓰고 버린다. 다만 저장된 값에서 일부를 짐작할 수는 있다. `first_home_ltv`는 생애최초라는 뜻이고, `dsr`에 걸린 대출 금액은 공개된 금리와 규제 값으로 상환 여력(소득의 40%에서 기존 원리금을 뺀 값)을 거꾸로 계산할 수 있다.

**권한**

| 역할            | 할 수 있는 것                                                      |
| --------------- | ------------------------------------------------------------------ |
| `authenticated` | 자기 행의 읽기, 쓰기, 고치기, 지우기 (`auth.uid() = user_id`)      |
| `anon`          | 없음                                                               |
| `service_role`  | 없음. 수집 배치가 쓰는 역할이라 사용자 데이터에 닿지 않게 한다     |

익명 로그인 사용자의 역할은 `anon`이 아닌 `authenticated`다. 쓰기는 `POST /api/budget`이 사용자의 세션으로 하므로 RLS가 그대로 적용된다. 사용자가 API로 자기 행을 직접 고칠 수는 있지만 CHECK 제약 안에서만 가능하고 다른 사용자에게는 영향이 없다. 그래서 이 표의 값은 서버 계산을 거쳤다는 증명이 아닌, 사용자가 정한 자기 예산으로 읽는다. 요청이 겹치면 늦게 쓴 쪽이 남는다.

---

## API 필드 매핑

### 수집 건수 (매매 / 전월세 공통)

| 입력 | 저장 컬럼 | 뷰 컬럼과 처리 |
| --- | --- | --- |
| 응답 본문의 `totalCount` | `collect_run.total_count` | `collect_count_history.total_count`. 저장된 정수 또는 NULL 을 그대로 비교 |
| 수집 종류, 요청 `LAWD_CD`, `DEAL_YMD` | `collect_run.kind`, `lawd_cd`, `deal_ym` | 같은 이름의 뷰 컬럼. 변화 이력을 나누는 조합 |
| 수집 시작 시각, DB 회차 ID | `collect_run.started_at`, `id` | `started_at`, `run_id`. 관측 순서와 동점 순서를 결정 |

`prev_total_count`, `is_first_observation`, `valid_until` 은 API 필드가 아니라 위 뷰 규칙으로 계산한다.
이번 마이그레이션은 파서를 바꾸지 않는다. 현재 빈 태그 / 태그 부재는 0 으로 저장되고, 공백 / 비정수는 정수 변환에 실패한다. NULL 보존 처리는 다음 스텝이다.

### 매매 -- `getRTMSDataSvcAptTradeDev`

응답 32개 필드 중 25개 사용.

| API 필드                                                   | 컬럼                             | 변환                                   |
| ---------------------------------------------------------- | -------------------------------- | -------------------------------------- |
| `aptSeq`                                                   | `apt_seq`                        | 그대로                                 |
| `dealYear` `dealMonth` `dealDay`                           | `deal_date`                      | 3칸을 날짜 1칸으로                     |
| `excluUseAr`                                               | `exclu_use_ar`                   | 소수 4자리 반올림                      |
| `floor`                                                    | `floor`                          | 정수                                   |
| `dealAmount`                                               | `deal_amount`                    | **쉼표 제거.** `"110,000"` -> `110000` |
| `cdealType`                                                | `cdeal_type`                     | 빈 값 -> NULL                          |
| `cdealDay`                                                 | `cdeal_day`                      | `'20'` 을 앞에 붙여 날짜로             |
| `dealingGbn`                                               | `dealing_gbn`                    | 그대로                                 |
| `sggCd` `umdCd` `umdNm`                                    | `sgg_cd` `umd_cd` `umd_nm`       | 그대로                                 |
| `aptNm` `aptDong` `buildYear`                              | `apt_nm` `apt_dong` `build_year` | 그대로                                 |
| `jibun` `roadNm` `roadNmBonbun` `roadNmBubun`              | 같은 이름                        | 앞의 0 포함 원문 그대로                |
| `rgstDate`                                                 | `rgst_date`                      | `'20'` 을 앞에 붙여 날짜로             |
| `estateAgentSggNm` `slerGbn` `buyerGbn` `landLeaseholdGbn` | 같은 이름                        | 그대로                                 |

**안 쓰는 7개**: `bonbun` `bubun` (`jibun` 으로 충분) / `landCd` / `roadNmCd` `roadNmSeq` `roadNmSggCd` `roadNmbCd`

### 전월세 -- `getRTMSDataSvcAptRent`

응답 25개 필드 중 19개 사용. **필드명 일부가 소문자다** (`roadnm`, `roadnmbonbun`).

| API 필드                                    | 컬럼           | 변환                                        |
| ------------------------------------------- | -------------- | ------------------------------------------- |
| `aptSeq`                                    | `apt_seq`      | 그대로                                      |
| `dealYear` `dealMonth` `dealDay`            | `deal_date`    | 3칸을 날짜 1칸으로                          |
| `excluUseAr` `floor`                        | 같은 이름      | 매매와 동일                                 |
| `deposit`                                   | `deposit`      | 쉼표 제거. **빈 값을 0 으로 바꾸지 않는다** |
| `monthlyRent`                               | `monthly_rent` | 쉼표 제거. **빈 값은 0 으로**               |
| `contractType` `contractTerm`               | 같은 이름      | 원문                                        |
| `preDeposit` `preMonthlyRent`               | 같은 이름      | 쉼표 제거                                   |
| `useRRRight`                                | `use_rr_right` | 그대로                                      |
| `sggCd` `umdNm` `aptNm` `jibun` `buildYear` | 같은 이름      | 그대로                                      |
| `roadnm`                                    | `road_nm_full` | **조립하지 말 것.** 번지가 이미 들어 있다   |

**안 쓰는 6개**: `roadnmcd` `roadnmseq` `roadnmsggcd` `roadnmbcd` `roadnmbonbun` `roadnmbubun`

### API 에 원본이 없는 컬럼

| 컬럼                             | 어디서 오나                |
| -------------------------------- | -------------------------- |
| `id`                             | DB 가 자동 부여            |
| `trade_count` `ambiguous_cancel` | 수집 스크립트의 병합 결과  |
| `deal_ym`                        | `deal_date` 에서 자동 계산 |
| `is_current`                     | 수집 스크립트의 표시       |
| `first_seen_at` `last_seen_at`   | 적재 시각                  |

<br/>

## 수집 스크립트가 지켜야 할 규칙

DDL 로는 강제할 수 없다. 어기면 멱등성이 깨진다.

### 1. 빈 문자열은 NULL 로 바꿔서 보낸다

빈 값과 "값이 없다"를 DB 에서 구분하기 위해서다. 실측에서 "한쪽은 비어 있고 한쪽은 채워진" 중복이 가장 많았다 (매매 19건, 전월세 11건).

**빈 값이 이미 채워진 값을 덮지 않게 막는 것은 스크립트가 아니라 DB 트리거다.**

수집기는 PostgREST 로 upsert 를 보내는데, PostgREST 가 만드는 SQL 은 이 모양이다.

```sql
ON CONFLICT (자연키) DO UPDATE SET apt_dong = EXCLUDED.apt_dong
```

`coalesce` 가 없다. **payload 의 NULL 이 기존 값을 그대로 지운다.** payload 에서 NULL 인 키를 빼는 방법도 못 쓴다. PostgREST 는 한 번에 보내는 객체들의 키가 전부 같기를 요구하고(`PGRST102`), 값 조합별로 요청을 쪼개면 묶어 보내는 의미가 없어진다.

그래서 `trade` 와 `rent` 에 BEFORE UPDATE 트리거를 걸어 NULL 을 옛 값으로 되살린다.

```
trg_trade_keep_filled   supabase/migrations/20260820160000_keep_filled_values.sql
trg_rent_keep_filled
```

이력 트리거(AFTER UPDATE)보다 먼저 돌기 때문에 가짜 변경 이력도 생기지 않는다.

### 2. 배치 안에서 자연키별로 먼저 합친 뒤 한 번에 넣는다

전월세는 확정일자 자료와 거래신고 자료가 **같은 응답에 함께 온다.** 행을 하나씩 순서대로 넣으면 **어느 것이 먼저 오느냐에 따라 결과가 달라진다.** 순서가 바뀌면 결과가 바뀌므로 멱등하지 않다. 1번 규칙만으로는 못 막는다.

합치는 단계가 **두 개**라는 점에 주의한다. 규칙이 서로 다르다.

| 단계 | 무엇과 무엇을 합치나                  | 규칙                            |
| ---- | ------------------------------------- | ------------------------------- |
| 1    | 같은 응답 안의 여러 행 -> 넣을 값 1개 | 아래 표                         |
| 2    | 넣을 값 1개 -> DB 에 이미 있는 행     | `coalesce(excluded.x, trade.x)` |

**1단계: 응답 안에서 합치기**

| 필드                                       | 규칙                                                                        | 왜                                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 자연키 5칸                                 | 그룹 안에서 항상 같다                                                       | 같은 키로 묶였으니 정의상 동일                                         |
| `cdeal_type`                               | `O` 우선                                                                    | 하나라도 해제면 그 거래는 해제된 것                                    |
| `cdeal_day`                                | 가장 이른 날                                                                | 해제는 한 번 일어난다. 첫 통지가 실제 시점에 가깝다                    |
| `apt_dong`, `rgst_date`, 그 밖의 부가 필드 | 비어 있지 않은 값 우선. **서로 다른 값이 둘 이상이면 채우지 않는다 (NULL)** | 어느 값이 맞는지 모른다. 하나를 고르면 틀릴 수 있는 사실을 넣는 것이다 |

마지막 줄이 이 프로젝트의 원칙과 직결된다. **모르는 것은 추측으로 메우지 않고 비워 둔다.**

**2단계: DB 와 합치기**

여기서는 NULL 이 기존 값을 덮지 않는다. **1번 규칙의 BEFORE UPDATE 트리거가 막는다.** 1단계에서 값이 충돌해 NULL 이 됐더라도, DB 에 이전 회차가 확보해 둔 값이 있으면 그쪽이 남는다.

### 3. 빈 값 처리를 감사 스크립트와 똑같이 한다

기준은 `scripts/recon.py` 의 `_BLANK_DEFAULT` 다.

- `monthly_rent` 만 빈 값 -> `0`
- 나머지 자연키 칸은 빈 값이면 그 행을 버린다
- `deposit` 은 기본값을 두지 않는다. **"안 적혀 있다"와 "0원이다"는 다른 사실이다**

적재가 감사보다 느슨하면 DB 행이 더 많아지고, 엄격하면 더 적어져서 앞서 확인한 유일성 결과를 그대로 쓸 수 없다.

### 4. (수집종류, 구, 계약월) 한 칸 = 트랜잭션 한 개

중간에 에러가 나면 그 칸을 통째로 되돌리고 `status = 'error'` 로 남긴다. 반쯤 들어간 상태를 만들지 않는다.

### 5. 수집 회차 번호를 요청에 실어 보낸다

이력 트리거가 이 값을 읽어 `deal_change_log.run_id` 를 채운다. 빠뜨리면 "이 정정이 어느 회차에서 발견됐나"를 알 수 없다.

번호를 넘기는 방법이 두 가지고, 누가 고치느냐에 따라 다르다.

| 누가 고치나 | 방법 |
| --- | --- |
| 수집 스크립트 (PostgREST) | 요청 헤더 `X-Run-Id: <collect_run.id>` |
| SQL Editor 에서 직접 | `select set_config('stance.run_id', '<collect_run.id>', true);` |

스크립트가 `set_config` 를 못 쓰는 이유는 **PostgREST 가 요청마다 새 세션이라 심어둔 값이 남지 않기** 때문이다. 대신 PostgREST 는 요청 헤더를 그 트랜잭션 안에서 읽게 해준다.

`upsert` 와 `is_current` 마킹 **양쪽 모두** 헤더를 붙여야 한다. 한쪽만 붙이면 그쪽 이력에만 번호가 남는다.

### 6. 전용면적 계산에 실수(float) 를 거치지 않는다

`Decimal` 로 소수 4자리 반올림한다 (`recon.py` 의 `_norm_one` 과 동일). float 는 근사값이라 `84.98` 이 `84.98000000000001` 로 저장될 수 있고, 그러면 자연키가 흔들려 같은 거래를 다른 거래로 본다.

`numeric(9,4)` 는 소수 5자리가 들어와도 **에러 없이 조용히 반올림한다.** 실측상 5자리는 없었지만, 25개 구로 넓힐 때 스크립트가 원문 자릿수를 검사해야 한다.

### 7. 날짜 변환에 실패하면 추측으로 메우지 않는다

없는 날짜면 그 행을 버리고 개수를 기록한다.

<br/>

### place

역과 초등학교의 위치다. `python3 scripts/places.py`가 `data/places.csv`를 적재한다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `place_id` | `text` | PK. 초등학교는 원본의 학교ID, 역은 `노선명:역사명` |
| `kind` | `text` | `역` 또는 `초등학교` |
| `name` | `text` | 화면에 보이는 이름. 역은 괄호 설명을 떼고 `역`으로 끝나게 맞춘 값 |
| `line` | `text` | 역의 노선명. 초등학교는 NULL |
| `lat` `lon` | `numeric(10,7)` | 위도와 경도(WGS84). 범위 제약은 `complex`와 같음 |
| `geog` | `geography(Point, 4326)` | `lat`, `lon`에서 만들어지는 칸. 적재할 때 보내지 않는다 |

- 환승역은 노선마다 한 행이다. 노선에 따라 승강장 자리가 수백 m 떨어진 역이 있어 합치지 않는다. 이름이 같은 다른 역(2호선 신촌역과 경의중앙선 신촌역)도 있으므로 화면은 `name`과 `line`을 함께 보인다
- 서울과 그 둘레(위도 37.2부터 37.9, 경도 126.5부터 127.5)만 담는다. 시 경계의 단지는 경기도의 역이나 학교가 더 가까울 수 있다
- 초등학교는 원본에서 운영 중인 학교만 담는다
- `kind`마다 `geog`의 부분 GiST 인덱스가 있다
- PostGIS는 `extensions` 스키마에 설치한다. `public`에 두면 `spatial_ref_sys` 표가 API로 노출된다

`data/places.csv`는 `python3 scripts/places.py --build --stations 원본.xlsx --schools 원본.csv`로 만든다. 원본은 공공데이터포털의 전국도시철도역사정보표준데이터(국가철도공단, `전체_도시철도역사정보_20260630.xlsx`)와 전국초중등학교위치표준데이터(한국교육시설안전원, `한국교육시설안전원_초중등학교위치.csv`)이고 저장소에 두지 않는다. 스크립트에 두 원본의 SHA-256이 적혀 있어 다른 판을 넣으면 멈춘다.

역 원본에는 좌표가 이웃 역의 자리에 찍힌 행이 있다. 4호선 이촌과 5호선 마곡 두 건은 서울교통공사 좌표 파일의 값으로 바꾸고, 값은 스크립트의 상수에 있다. 같은 노선의 다른 역이 200m 안에 있으면 생성이 멈추므로 새 판에서 같은 오류가 생기면 걸린다.

파일에서 빠진 `place_id`가 DB에 남아 있으면 적재는 아무것도 쓰지 않고 멈춘다. `complex_nearest`가 그 행을 참조할 수 있어 스크립트가 지우지 않는다. 수집 워크플로가 돌지 않을 때 아래 순서로 처리한다.

1. SQL Editor에서 그 장소를 참조하는 거리 행을 지우고 장소를 지운다

```sql
begin;
delete from public.complex_nearest
  where station_id in ('지울 place_id') or school_id in ('지울 place_id');
delete from public.place where place_id in ('지울 place_id');
commit;
```

2. `python3 scripts/places.py`로 새 파일을 적재한다
3. `python3 scripts/refresh_stats.py`로 거리를 다시 계산한다. 1에서 지운 단지의 행이 새 장소로 다시 생긴다

### complex_nearest

좌표가 있는 단지마다 가장 가까운 역과 초등학교를 담는다. 좌표가 없는 단지는 행이 없다. 거리를 0이나 NULL로 채운 행은 두지 않는다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `apt_seq` | `text` | PK. `complex(apt_seq)` 참조 |
| `station_id` | `text` | 가장 가까운 역. `place(place_id)` 참조 |
| `station_m` | `integer` | 그 역까지의 직선거리(m) |
| `school_id` | `text` | 가장 가까운 초등학교. `place(place_id)` 참조 |
| `school_m` | `integer` | 그 학교까지의 직선거리(m) |
| `refreshed_at` | `timestamptz` | 이 행의 값이 마지막으로 바뀐 시각 |

- 거리는 구면 위의 직선거리다. 걷는 거리가 아니고, 도보 시간으로 바꾼 값도 저장하지 않는다
- 가장 가까운 초등학교는 배정 학교가 아니다. 배정은 통학구역으로 정해진다
- 찾기(`<->`)와 저장(`st_distance(a, b, false)`)을 모두 구면으로 한다. `st_distance`의 기본값인 타원체와 섞으면 인덱스가 찾은 1위가 저장할 거리의 1위와 다를 수 있다
- 같은 자리에 있는 장소가 여럿이면 `place_id`가 앞서는 쪽을 고른다
- `refresh_complex_nearest()`가 계산한다. 달라진 행만 고치고, 좌표가 사라진 단지의 행은 지운다. `place`에 역이나 초등학교가 하나도 없으면 예외로 멈춘다
- 매일 갱신에서는 단지 마스터 적재, `coords.py`, `refresh_stats.py` 순서로 돈다. 좌표가 먼저 맞춰져야 그날의 좌표로 거리를 잰다

### kapt_info

K-apt 관리정보 파일(`data/seoul-apt-info.csv`)의 단지별 속성이다. `python3 scripts/kapt_info.py`가 파일 전체를 적재하고, 수집 워크플로의 `kapt_info` job이 매일 파일과 맞춘다. 파일에서 빠진 코드의 행은 `--prune`을 붙여 실행할 때만 지운다. 잘린 파일이 들어와도 행이 지워지지 않게 하려는 것이다.

| 컬럼 | 타입 | 뜻 |
| --- | --- | --- |
| `kapt_code` | text PK | 관리정보의 단지 코드 |
| `kapt_name` | text | 관리정보의 단지 이름. 거래 단지의 이름과 다를 수 있다 |
| `corridor_type` | text | 계단식, 혼합식, 복도식, 기타. 원본이 비면 NULL |
| `heating_type` | text | 개별난방, 지역난방, 중앙난방, 기타. 원본이 비면 NULL |
| `parking_count` | integer | 주차대수. 원본이 비었거나 0이면 NULL |
| `households` | integer | 관리정보의 전체 세대수. 원본이 비었거나 0이면 NULL |
| `loaded_at` | timestamptz | 행을 처음 넣은 시각 |

원본의 0은 값이 없다는 뜻으로 쓰인다. 세대수가 0인데 주차대수가 적힌 행이 있어 0을 그대로 두면 나눗셈의 분모가 된다.

`complex.kapt_code`에서 이 표로 FK를 걸지 않았다. 대응표 적재와 이 표의 적재가 서로의 순서에 묶이지 않게 하려는 것이다.

### complex_kapt_view (뷰)

단지마다 한 행이고 `complex.kapt_code`로 `kapt_info`를 잇는다. 화면은 이 뷰만 읽는다.

- `kapt_shared_count`는 같은 코드를 쓰는 단지 수다. 2 이상이면 값 칸이 전부 NULL이다. 한 관리 단위의 주차대수를 떨어진 단지 여럿에 그대로 보일 수 없어서다
- 세대당 주차대수는 뷰에 없다. 화면 쪽 순수함수가 `parking_count`를 `households`로 나눈다. 분모로 명부의 세대수(`complex_registry_view`)를 쓰지 않는다. 기준 시점과 단지 범위가 다른 두 수를 나누게 된다

## 정제 규칙이 어디서 도는가

같은 "정제"라도 도는 자리가 다르다. 새 규칙을 넣을 때 어느 쪽인지 먼저 정한다.

| 규칙                                    | 위치                             | 언제               |
| --------------------------------------- | -------------------------------- | ------------------ |
| 자연키 중복 병합 (해제 쌍 합치기)       | `scripts/collect.py`             | 적재 직전          |
| 빈 값이 채워진 값을 덮지 않게           | DB 트리거 `keep_filled_values`   | UPDATE 직전        |
| 유효 거래 판정과 매매 파생값 저장 | DB 함수 `trade_stat_reason` + `refresh_trade_stats` | 갱신할 때 |
| 순수전세와 갱신계약 재료 판정, 전월세 파생값 저장 | DB 함수 `refresh_rent_stats` | 갱신할 때 |
| DB 판정과 같은 규칙 대조 | `src/lib/domain/clean.ts` (S2 예정) | 고정 입력으로 대조하는 순수 함수 |

기준은 **"원본을 바꾸는가"** 다.

- 병합은 저장 형태를 정하는 일이라 적재 때 한 번만 돈다
- 직거래와 해제 제외는 원본을 지우지 않고 갱신 함수에서 판정한다. 원장에는 직거래도 해제도 그대로 남아 있다

<br/>

## 권한

`GRANT` 와 RLS 는 서로 다른 층이다. `GRANT` 에서 막히면 RLS 는 검사조차 되지 않는다 (에러 42501).

| 테이블                          | 브라우저 (anon / authenticated) | 수집 스크립트 (service_role) |
| ------------------------------- | ------------------------------- | ---------------------------- |
| `trade` `rent`                  | 읽기만                          | 읽기, 넣기, 고치기           |
| `complex` `complex_area`        | 읽기만                          | 읽기, 넣기, 고치기           |
| `reb_complex`                  | 읽기만                          | 읽기, 넣기, 고치기           |
| `complex_registry_view` (뷰)    | 읽기만                          | 읽기만                      |
| `complex_area_registry_view` (뷰) | 읽기만                        | 읽기만                      |
| `kapt_info`                     | 읽기만                          | 읽기, 넣기, 고치기, 지우기   |
| `complex_kapt_view` (뷰)        | 읽기만                          | 읽기만                      |
| `deal_change_log` `collect_run` | 접근 불가                       | 읽기, 넣기, 고치기           |
| `collect_count_history` (뷰)    | 접근 불가                       | 읽기만                      |
| `trade_group_stats` `trade_complex_stats` `rent_group_stats` | 읽기만 | 읽기만. 쓰기는 갱신 함수 내부에서만 |
| `group_jeonse_ratio_view` (뷰) | 읽기만 | 읽기만 |
| `search_group_view` (뷰) | 읽기만 | 읽기만 |
| `place` | 읽기만 | 읽기, 넣기, 고치기 |
| `complex_nearest` | 읽기만 | 읽기만. 쓰기는 갱신 함수 내부에서만 |

| 함수 | anon / authenticated | service_role |
| --- | --- | --- |
| `trade_stat_reason(boolean, boolean, text, text)` | 실행 불가 | 실행 가능 |
| `refresh_trade_stats()` | 실행 불가 | 실행 가능 |
| `refresh_rent_stats()` | 실행 불가 | 실행 가능 |
| `refresh_complex_nearest()` | 실행 불가 | 실행 가능 |
| `district_floor_prices(numeric)` | 실행 가능 | 실행 가능 |

`district_floor_prices`는 구마다의 최저 거래금액을 조회 하나로 돌려주는 읽기 함수다. 부른 역할의 권한(`security invoker`)으로 `search_group_view`를 읽는다.

앞의 네 함수는 PUBLIC, anon, authenticated의 실행 권한을 회수한 뒤 service_role에만 실행 권한을 준다. 갱신 함수는 소유자 권한(`security definer`)으로 실행하며 `search_path = ''`로 고정하고 본문의 테이블과 함수에 `public.`을, PostGIS의 함수와 연산자에 `extensions.`을 붙인다.

- RLS는 13개 테이블 모두 켠다. `user_budget`에는 자기 행만 허용하는 정책을 두고, `trade`/`rent`/`complex`/`complex_area`/`reb_complex`/`trade_group_stats`/`trade_complex_stats`/`rent_group_stats`/`place`/`complex_nearest`에 전체 읽기 정책을 둔다
- `anon` 을 넣는 이유: 익명 세션 발급이 끝나기 전에 데이터를 요청하는 구간이 있고, 그때 역할은 `authenticated` 가 아니라 `anon` 이다
- 수집 스크립트에 **DELETE 를 주지 않는다.** 이 설계는 upsert 와 표시만 쓰므로 지울 일이 없다. 권한이 없으면 실수도 없다
- Supabase 는 새 테이블에 권한을 자동으로 주므로 `revoke` 를 먼저 하고 `grant` 한다. `grant` 는 더하기만 하기 때문이다

<br/>

## 검증

### 확인한 것

| #   | 확인                                  | 결과                    |
| --- | ------------------------------------- | ----------------------- |
| 1   | 마이그레이션 전문을 연속 2회 실행     | 에러 없음               |
| 2   | 같은 행을 3번 넣었을 때 행 수         | 1 (안 늘어남)           |
| 3   | 값이 같은 2회차에 이력이 쌓이는지     | 0건 (안 쌓임)           |
| 4   | 등기일만 바뀐 3회차에 이력이 쌓이는지 | 1건                     |
| 5   | 이력에 기록된 바뀐 칸                 | `{rgst_date}` 만 정확히 |
| 6   | 이력과 수집 회차 연결                 | `run_id` 채워짐         |
| 7   | `deal_ym` 자동 계산                   | `202607`                |
| 8   | 이력이 있는 원본을 지우려 하면        | 거부됨 (RESTRICT)       |
| 9   | `rent` 도로명에 번지가 두 번 들어갔는지 | 0건 (서울 25구 505,077행) |

### 재현 방법

Supabase SQL Editor 에서 실행한다. 마지막 `rollback` 으로 흔적이 남지 않는다.

```sql
begin;

insert into public.collect_run (kind, lawd_cd, deal_ym, status)
values ('trade', '11680', '202607', 'running');
select set_config('stance.run_id',
                  (select max(id)::text from public.collect_run), true);

-- 1회차, 2회차: 완전히 같은 값을 두 번
insert into public.trade (apt_seq, deal_date, exclu_use_ar, floor, deal_amount,
                          sgg_cd, apt_nm, umd_nm)
values ('TEST-0001', '2026-07-27', 30.58, 5, 33800, '11680', '검증용단지', '도곡동')
on conflict (apt_seq, deal_date, exclu_use_ar, floor, deal_amount) do update
   set last_seen_at = now();
-- (같은 문장을 한 번 더 실행)

-- 3회차: 등기일만 채움
insert into public.trade (apt_seq, deal_date, exclu_use_ar, floor, deal_amount,
                          sgg_cd, apt_nm, umd_nm, rgst_date)
values ('TEST-0001', '2026-07-27', 30.58, 5, 33800, '11680', '검증용단지', '도곡동',
        '2026-08-11'::date)
on conflict (apt_seq, deal_date, exclu_use_ar, floor, deal_amount) do update
   set rgst_date    = coalesce(excluded.rgst_date, public.trade.rgst_date),
       last_seen_at = now();

select (select count(*) from public.trade
          where apt_seq = 'TEST-0001')                     as trade_rows,   -- 기대 1
       (select count(*) from public.deal_change_log
          where old_row ->> 'apt_seq' = 'TEST-0001')       as log_rows,     -- 기대 1
       (select changed_fields from public.deal_change_log
          where old_row ->> 'apt_seq' = 'TEST-0001')       as fields;       -- 기대 {rgst_date}

rollback;
```

### 전월세 도로명 검증 (강남구)

`rent` 의 도로명 칸은 `road_nm_full` **하나뿐이다.** 번지가 이미 붙어서 온다.
`trade` 처럼 `road_nm` + `road_nm_bonbun` 을 조립하면 "삼성로 212 212" 가 된다.

**틀린 컬럼명으로 돌리면 검증이 통과한 것으로 오인된다.** `road_nm` 을 참조하면
`42703 column "road_nm" does not exist` 로 끝나는데, 이건 쿼리가 안 돌았다는 뜻이지
번지 중복이 없다는 뜻이 아니다.

```sql
select count(*)                                                         as rows_total,
       count(*) filter (where road_nm_full is null)                     as road_null,
       count(*) filter (where road_nm_full !~ ' \d+(-\d+)?$')             as no_bonbun,
       count(*) filter (where road_nm_full ~ '(\d+(-\d+)?)\s+\1(\s|$)')   as dup_bonbun
  from public.rent
 where sgg_cd = '11680';
```

| 칸           | 뜻                            | 기대 |
| ------------ | ----------------------------- | ---- |
| `rows_total` | 강남구 전월세 행 수           | 수집분만큼 |
| `road_null`  | 도로명이 비어 있는 행         | 있을 수 있다. 세어서 드러내기만 한다 |
| `no_bonbun`  | 끝이 번지로 끝나지 않는 행    | 강남구 0. 서울 전체는 8 (성북구 고려대로, 원문에 번지 없음) |
| `dup_bonbun` | 같은 번지가 두 번 들어간 행   | **0. 이 칸 하나가 합격선이다** |

**2026-09-07 결과.** 강남구 43,958행 / `road_null` 3 / `no_bonbun` 0 / `dup_bonbun` 0.
distinct 675개가 전부 "도로명 번지" 두 토큰이었다.
서울 25구 전체로도 돌렸다. 505,077행 / `road_null` 1,117 / `no_bonbun` 8 / `dup_bonbun` 0.

`no_bonbun` 8건은 성북구 `고려대로` 한 값이고 원문에 번지가 없다.
**`road_null` 과 `no_bonbun` 은 합격선이 아니라 관측값이다.** 번지를 조립했는지는
`dup_bonbun` 만으로 판정한다.

**통과만 보고 끝내지 않는다.** 검사식이 살아 있는지 아래로 확인한다.
`dup_bonbun` 이 `삼성로 212 212` 와 `삼성로 212-3 212-3` 을 잡고,
`no_bonbun` 이 `삼성로` 를 잡아야 한다.

```sql
select v,
       v !~ ' \d+(-\d+)?$'           as no_bonbun,
       v ~ '(\d+(-\d+)?)\s+\1(\s|$)' as dup_bonbun
  from (values ('삼성로 212'),
               ('삼성로 212 212'),
               ('압구정로29길 23'),
               ('압구정로29길 23 23'),
               ('삼성로 212-3 212-3'),
               ('삼성로')) t(v);
```

### 수집기로 확인한 것 (강남구 2026-07)

`scripts/collect.py` 를 실제로 돌려 확인했다.

| 확인 | 결과 |
| --- | --- |
| 1회차 적재 | 응답 150건 -> 병합 148행. `넣음 148 / 고침 0 / 안바뀜 0` |
| **2회차를 `--no-resume` 으로** | `넣음 0 / 고침 0 / 안바뀜 148`. 행 수 그대로 |
| 2회차 변경 이력 | 0건 |
| 세 수의 합 | `넣음 + 고침 + 안바뀜` = 적재한 행 수 |
| 응답에서 사라진 행 표시 | 가짜 행을 심고 재수집 -> `is_current = false` 1건, 이력에 `{is_current}` |
| 이력과 수집 회차 연결 | 스크립트가 고친 건 `run_id` 채워짐, SQL Editor 로 고친 건 비어 있음 |
| 배치 안 병합이 순서에 안 흔들리는지 | 순열 전수 비교 7케이스 통과 |
| 전월세 2페이지 | 응답 1,168건 -> 병합 1,130행. 순수 전세 538건(47.6%) |
| 값이 갈린 칸 | `pre_deposit` 1건. `data/recon-summary.md` 의 실측과 일치 |

마지막 줄이 중요하다. **감사 스크립트(`recon.py`)와 수집기가 같은 결론에 도달했다.** 두 파일의 정규화 규칙이 어긋나지 않았다는 증거다.

수집을 두 번 하는 사이에 `total_count` 가 늘어난 것도 확인했다. 매매 148 -> 150, 전월세 1,130 -> 1,168. **최근 3개월을 다시 수집하는 이유가 실측으로 다시 확인됐다.**

### 아직 확인 못 한 것

| 항목                                   | 왜 지금 못 하나                     | 언제              |
| -------------------------------------- | ----------------------------------- | ----------------- |
| RLS 가 브라우저의 쓰기를 실제로 막는지 | 설정만 확인했고 실제 요청은 안 해봄 | 앱 연결 후        |
| `cdeal_type` 에 `O` 외의 값이 오는지   | 강남구에는 없었음                   | 25개 구로 넓힐 때 |
| 인덱스가 실제로 쓰이는지               | 검색 화면 쿼리가 안 정해짐          | 화면 작업 시      |
| 겹쳐 실행했을 때 건수 계산이 맞는지    | Actions 워크플로가 아직 없음        | 워크플로 작성 후  |

<br/>

## 알려진 한계

| 한계                           | 내용                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------ |
| 별개 거래가 합쳐짐             | 자연키가 같은 다른 거래 6건(0.056%)이 1행이 된다. 건수는 `trade_count` 로 보존 |
| 금액 정정을 못 잇는다          | 정정인지 원래 다른 거래인지 원본으로 구분 불가. `is_current` 로 흔적만 남김    |
| 소수 5자리가 조용히 반올림됨   | `numeric(9,4)` 는 에러를 내지 않는다. 스크립트가 검사해야 한다                 |
| 해제/과거 행도 브라우저에 노출 | 읽기 정책이 전체 허용이라 앱이 필터를 빠뜨리면 화면에 뜬다                     |
| 수집 중 신고가 들어오면        | 페이지 경계가 어긋날 수 있다. 다음 회차 upsert 로 흡수된다                     |
| 오래된 구간의 정정, 해제       | 최근 3개월만 다시 수집하므로 그 밖의 변화는 반영되지 않는다                    |
| 합쳐진 전월세 행의 종전 값 | 자연키가 같은 계약이 한 행으로 합쳐지면 종전 보증금과 종전 월세를 계약별로 알 수 없다. 갱신계약 재료에서 뺀다 |
| 값을 일부러 비울 수 없다       | 빈 값 보호 트리거가 막는다. 아래 참고                                          |
| 넣은 수를 세는 방식            | 같은 구간을 두 프로세스가 동시에 돌면 계산이 어긋난다. 아래 참고               |

### 값을 일부러 비우려면 트리거를 잠깐 꺼야 한다

`keep_filled_values` 트리거는 보호 목록에 있는 칸을 NULL 로 바꾸는 것을 막는다. 빈 값이 실수로 기존 값을 덮는 것을 막으려고 만든 것이라, 의도적인 삭제도 같이 막힌다.

```sql
alter table public.trade disable trigger trg_trade_keep_filled;
-- 원하는 UPDATE
alter table public.trade enable  trigger trg_trade_keep_filled;
```

### 넣은 수와 고친 수는 앞뒤를 재서 구한 값이다

PostgREST 는 upsert 를 하고 나서 넣은 건지 고친 건지 알려주지 않는다. 그래서 적재 전후로 행 수를 세고, 그 사이에 늘어난 이력 행 수를 고친 수로 본다.

기준을 시각이 아니라 **이력 테이블의 `id`** 로 잡았다. 시각으로 자르면 스크립트가 도는 컴퓨터 시계와 DB 시계가 어긋날 때 틀리기 때문이다.

**같은 구간을 두 프로세스가 동시에 돌면 이 계산이 어긋난다.** 데이터가 깨지지는 않지만(자연키 upsert 라 결과는 같다) 기록된 숫자를 믿을 수 없게 된다. 동시 실행을 막는 것은 GitHub Actions 의 `concurrency` 설정이다.

### 해제된 거래를 특정할 수 없을 때

자연키가 같은 정상 거래가 2건 이상인데 해제 통지가 있으면, **어느 거래가 해제됐는지 알 수 없다.** 원본에 1:1 로 대응하는 거래 ID 가 없어서 생기는 정보 부족이라 알고리즘으로 풀리지 않는다.

이 경우 `ambiguous_cancel = true` 로 표시하고, 통계에서는 **해제 불분명** 사유로 제외한다. 정정됨 다음, 해제보다 먼저 판정한다.

**이 판정이 "안전한 쪽"인 것은 아니다.** 정상 2건 중 1건만 해제됐는데 2건 모두 해제로 취급하면 유효 표본을 실제보다 적게 잡는 것이다. 그런데도 이쪽을 고른 이유는 **없는 정보를 만들지 않는다**는 원칙 때문이다. "해제됐을 수도 있는 거래를 시세에 넣지 않는다"이지 "틀려도 안전하다"가 아니다.

DB 에 표시를 남기는 비용은 컬럼 하나뿐이고, 대신 나중에 "왜 이 거래가 통계에서 빠졌지"를 추적할 수 있다. 빈도는 `data/recon-summary.md` 에 실측으로 기록한다.

### 단지 정보가 두 곳에 있을 때 어느 쪽이 진실인가

`trade` / `rent` 에는 단지 속성(`apt_nm`, `road_nm`, `jibun`, `build_year`, `umd_nm` 등)이 **거래 행마다 반복해서** 들어 있다. 같은 사실이 거래 행과 `complex` 두 곳에 존재한다.

`trade` / `rent` 에 남는 단지 속성(`apt_nm`, `road_nm`, `jibun`, `build_year` 등)은 **그 시점 응답의 원본 스냅샷**이고, **화면이 읽는 단지명과 주소 같은 기본 단지 속성은 항상 `complex`에서 가져온다.** 세대수와 명부 사용승인일은 `complex_registry_view` / `complex_area_registry_view`로 읽는다. 사용승인일은 `complex_registry_view`에 있다.

| 어디                 | 무엇인가                       | 화면이 읽나 |
| -------------------- | ------------------------------ | ----------- |
| `trade` / `rent` 의 단지 속성 | 그 시점 응답의 **원본 스냅샷** | 아니오      |
| `complex`                     | 기본 단지 속성을 읽는 **유일한 곳** | 예       |
| `complex_registry_view` / `complex_area_registry_view` | 세대수와 명부 사용승인일을 읽는 곳 | 예 |

중복이지만 `trade` / `rent` 쪽을 지우지 않는다. 매일 다시 수집하면 **마스터에 없는 `apt_seq` 가 들어오는데**, 그때 그 단지 정보의 유일한 출처가 거래 행이기 때문이다.

`complex` 에 아직 없는 새 `apt_seq` 는 `수집된 apt_seq 집합 - complex의 apt_seq 집합`으로 찾는다. 별도 감지 상태나 임계값을 만들지 않는다.
