# stance

집을 찾는 순서를 뒤집은 서울 아파트 탐색 웹앱입니다. 매물을 보기 전에 관점(거주, 자산)을 진단하고 예산을 확정한 다음, 그 예산을 기준선으로 단지를 봅니다.

배포 주소: https://stance-five.vercel.app/

## 화면

| 화면 | 주소 | 하는 일 |
| --- | --- | --- |
| 첫 화면 | `/` | 관점, 예산, 탐색, 임장으로 이어지는 여정 지도 |
| 온보딩 | `/onboarding` | 관점과 예산을 차례로 묻는 질문. 한 화면에 한 질문 |
| 결과 | `/onboarding/result` | 대출 한도, 그 한도를 정한 제약, 부대비용 |
| 검색 | `/search` | 예산 안에 드는 단지를 구와 면적대로 좁혀 보기 |
| 단지 상세 | `/complex/[id]` | 거래 목록, 관점에 따른 지표, 금리가 오를 때의 상환 부담 |
| 저장 목록 | `/my` | 저장한 단지와 임장 기록이 있는 단지 |
| 임장 기록 | `/my/visit/[id]` | 현장에서 본 것을 적는 체크리스트. 기록할 때의 값과 지금 값을 나란히 보기 |
| 비교 | `/my/compare` | 임장 기록 여러 개를 한 표로 보기 |

로그인 없이 익명 세션으로 시작합니다. 저장 목록에서 구글 계정에 연결하면 다른 기기에서도 같은 기록을 이어 씁니다.

## 임장 기록

단지를 저장하고 현장에 가서 본 것을 체크리스트로 적습니다.

- 온보딩에서 정해진 관점에 따라 체크리스트 항목이 바뀝니다. 거주 관점은 채광, 소음, 경사를 적고 자산 관점은 전세 매물 수와 중개사에게 들은 네고 폭을 적습니다
- 기록을 만들 때의 실거래가 범위와 예산 판정을 함께 남겨, 나중에 다시 열면 지금 값과 견줄 수 있습니다
- 저장을 풀어도 임장 기록은 남습니다 ([ADR 015](docs/decisions/015-visit-record-independent-of-saved.md))
- 호가는 수집하지 않습니다. 지금 가격은 사용자가 현장에서 들은 값으로 채웁니다 ([ADR 017](docs/decisions/017-no-asking-price-collection.md))
- 저장한 단지가 없으면 체험 데이터를 넣어 화면을 먼저 둘러볼 수 있습니다. 예시로 표시되고 한번에 지울 수 있습니다

## 데이터

국토교통부 실거래가 공개 API의 매매와 전월세를 씁니다.

- 서울 아파트를 단지의 면적 묶음 단위로 보면 상당수는 최근 1년 거래가 없습니다. 그런 곳에는 판정을 붙이지 않습니다
- 직거래와 해제된 거래는 시세판정에서 뺐습니다 ([ADR 005](docs/decisions/005-exclude-direct-and-cancelled-trades.md))
- 신고가 늦게 들어오고 정정과 해제가 뒤따르기 때문에 최근 몇 달을 매일 다시 받고, 자연키 upsert로 몇 번을 받아도 행 수가 같게 했습니다 ([ADR 002](docs/decisions/002-natural-key-idempotency.md))
- 다른 명부와 짝을 못 찾은 단지의 값은 추측으로 채우지 않고 "정보 미확인"으로 보입니다 ([ADR 004](docs/decisions/004-complex-registry-layers.md))

## 설계 결정

결정마다 포기한 것을 함께 적었습니다. 전체 목록은 [docs/decisions](docs/decisions)에 있습니다.

| 결정 | 기록 |
| --- | --- |
| 로그인 없이 익명 세션으로 시작 | [ADR 001](docs/decisions/001-auth-as-upgrade-path.md) |
| 대출 한도는 TypeScript 순수함수로 계산하고 DB에는 정수 하나만 넘겨 단순 비교 | [ADR 009](docs/decisions/009-budget-calculated-in-app-layer.md) |
| 판정 기준선으로 사용자 예산을 씀 | [ADR 012](docs/decisions/012-user-budget-as-the-baseline.md) |
| 관점에 따른 화면 차이를 데이터 표로 둠 | [ADR 013](docs/decisions/013-viewpoint-as-data-table.md) |

규제 한도와 금리 같은 정책 값은 [config](config)의 JSON에 시행일과 함께 둡니다 ([ADR 016](docs/decisions/016-policy-values-in-config-files.md)). 동작을 코드가 아니라 버전 관리되는 설정으로 뺐습니다.

## 인프라 개념과 구현

| 개념 | 구현 |
| --- | --- |
| 최소 권한 | 워크플로 전체는 `contents: read`. 쓰기는 `keepalive` job에만 줌. `permissions`를 명시하면 적지 않은 권한은 전부 없어지므로 저장소 기본값 상속이 끊김 |
| 신뢰 경계 분리 | 외부 XML을 파싱하는 수집 job과 저장소에 push하는 job을 나눠, 외부 입력을 다루는 쪽에 쓰기 토큰을 주지 않음 |
| 자격증명 노출 경로 | 시크릿은 `env`로만 전달. 명령줄 인자는 러너의 프로세스 목록에 보임 |
| 중복 실행 방지 | Actions `concurrency` 그룹. PostgREST는 요청 하나가 세션 하나여서 advisory lock이 응답과 함께 풀림 |
| 정책 게이트 | Semgrep을 건전성 검사와 게이트 두 명령으로 나눠 실행. 한 줄로 합치면 `--severity=ERROR`가 `--strict`를 무력화함 |
| 불변 배포와 롤백 | Vercel이 커밋마다 배포를 따로 만들어, 이전 배포로 되돌리는 데 몇 초면 됨. 되돌아가는 것은 앱뿐이고 실행된 마이그레이션, 적재된 데이터, 봇 커밋은 그대로여서 마이그레이션을 확장과 축소로 나눔 |
| 인프라를 코드로 | [supabase/migrations](supabase/migrations)의 SQL과 [.github/workflows](.github/workflows)의 YAML |
| 측정으로 결정 | 매일 도는 수집의 실행 시간을 재고, 실행 시간 한도가 있는 요청 기반 함수를 기각 ([ADR 003](docs/decisions/003-actions-for-collection-batch.md)) |

## 검증

- 단위 테스트는 `src/lib/domain`의 순수함수가 대상이고, 이 범위를 Stryker의 뮤테이션 테스트로 검사합니다. 커버리지는 테스트가 아무것도 확인하지 않아도 오르지만, 뮤테이션 스코어는 코드를 일부러 바꿨을 때 테스트가 잡아내야 오릅니다
- CI에서 정적 분석과 뮤테이션 테스트를 돌리고, 뮤테이션 스코어가 70% 아래면 실패로 표시합니다
- 접근성 자동 검사를 화면과 Storybook 스토리에 돌렸고 위반이 없었습니다
- Lighthouse 모바일 성능은 배포 주소 기준으로 두 차례 재서 검색 92 -> 93, 상세 98 -> 100입니다

## 실행

```bash
npm install
cp .env.example .env    # 키마다 발급처가 파일 안에 적혀 있음
npm run dev
```

스키마는 [supabase/migrations](supabase/migrations)의 SQL을 파일 이름 순서대로 실행해 만듭니다. 수집 스크립트는 Python 표준 라이브러리만 씁니다.

```bash
set -a; source .env; set +a
python3 scripts/collect.py --recent-months 3 --dry-run    # DB에 쓰지 않고 건수만 확인
```

## 문서

- [docs/decisions](docs/decisions): 결정 기록
- [docs/troubleshooting.md](docs/troubleshooting.md): 막혔던 일의 증상, 원인, 해결, 재발 방지
- [docs/data/schema.md](docs/data/schema.md): 테이블 정의와 API 필드 대응
