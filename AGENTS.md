# AGENTS.md

서울 아파트 실거래 기반 프롭테크 웹앱. 1인 풀스택 개발.

## 서비스 개요

집을 찾는 순서를 뒤집는다: **관점 진단(거주 vs 자산) → 예산 확정 → 임장 단지 탐색**

## 스택

- Next.js (App Router) + TypeScript
- Supabase (Postgres + Auth + PostGIS) — 인증은 **익명 세션 기본, 구글은 승격**
- Tanstack Query + Zustand + React Hook Form
- Tailwind + shadcn/ui
- Vercel (main 머지 = 자동 배포)
- 배치: 로컬 스크립트 + GitHub Actions cron
- 테스트: Vitest (예산 계산 / 적합도 판정 / 정제 규칙 3영역만)

## 명령어

```bash
npm run dev        # 개발 서버
npm run build      # 프로덕션 빌드 (푸시 전 반드시 통과)
npm run lint       # ESLint
npm run test       # Vitest. src/lib/domain 의 순수 함수만
npm run test:mutation   # Stryker. 뮤테이션 스코어가 70 아래면 실패
```

## 디렉토리

```
src/app/                  라우트 (/, /onboarding, /onboarding/result, /search, /complex/[id], /my, /my/visits, /my/visit/[id], /my/compare)
src/components/           UI 컴포넌트
src/lib/domain/           순수 함수 (부수효과 없음) = 단위 테스트 대상
src/lib/data/             Supabase 접근. 쿼리는 전부 여기로
src/lib/supabase/         client.ts(브라우저) / server.ts(서버)
config/                   regulation.json / market.json / assumptions.json / districts.json / journey.json
scripts/                  수집·정제 배치 (Python)
supabase/migrations/      스키마 DDL. SQL Editor 실행분을 파일로 남긴다
docs/api/                 REST Client(.http)
docs/decisions/           ADR — 선택 전의 판단
docs/troubleshooting.md   벌어진 일 — 증상 → 원인 → 해결 → 재발 방지 (파일 1개)
docs/data/                schema.md, API 필드 매핑표
data/                     matching-failures.csv 등 산출물
```

## 아키텍처 규칙

- **계산은 SQL이 아니라 앱 레이어에서.** DSR·한도는 TS 순수 함수로 계산 → 정수 하나를 쿼리 인자로 전달 → DB는 `WHERE price <= ?` 단순 비교만 (인덱스를 쓸 수 있는 꼴의 조건)
- **정책 값은 코드가 아니라 `config/*.json`.** 시행일 필드 유지
- **관점(거주/자산) 분기는 컴포넌트 분기가 아니라 설정 데이터.** `if (viewpoint === ...)`를 화면마다 쓰지 않는다
- **온보딩 단계 상태는 URL 쿼리가 소유.** Zustand는 세션 내 임시 UI 상태 전용
- **모바일 필터는 시트 닫힘(onClose)에 1회만 요청.** PC는 onChange
- **적재는 멱등해야 한다.** 자연키 unique 인덱스 + upsert. 같은 구간을 몇 번 다시 받아도 행 수가 같아야 한다

## 금지 (하드 룰)

- 서비스키·시크릿 하드코딩 금지. `.env`는 커밋하지 않는다 (`.env.example`만)
- data.go.kr 서비스키는 **디코딩 키**를 쓴다 (인코딩 키는 이중 인코딩되어 에러 30)
- 매칭 실패를 추측으로 메우지 않는다 → `NULL` + "정보 미확인" 표시
- 화면에 검증되지 않은 통계·근거 없는 사실 주장을 넣지 않는다
- "배정 초등학교"라고 쓰지 않는다 → "가장 가까운 초등학교"
- 화면에 "폰지","투기" 단어를 직접 노출하지 않는다
- 판정 라벨을 새로 만들지 않는다. 임계값이 필요하면 **사용자 예산**을 기준선으로 쓴다
- 크롤링 금지 (호가,매물 수집 전면 폐기)
- 기능 스펙을 데이터 확인 전에 미리 쓰지 않는다
- 새 테이블을 만들 때 `GRANT`를 같은 SQL 블록에 넣는다 (RLS만 걸면 42501)

## 마이그레이션 규칙

```
확장 단계   컬럼과 테이블을 추가만 한다. 기존 것을 지우거나 이름을 바꾸지 않는다
축소 단계   새 코드가 배포되고 안정된 것을 확인한 "다음 작업일 이후" 에 지운다
한 머지에 확장과 축소를 함께 담지 않는다. 담는 순간 그 배포는 되돌릴 수 없는 배포가 된다
```

## 데이터 핵심 사실

- 매매는 **상세 API** `getRTMSDataSvcAptTradeDev` (기본 API에는 `aptSeq`가 없다)
- `DEAL_YMD`는 6자리 단일 월. 1콜 = 1개월. `numOfRows=1000`, 30tps → 0.2초 스로틀
- 매매↔전월세 조인 = `aptSeq`. 실거래↔K-apt 조인 = **도로명 단독**
- **매매/전월세 파서를 공유하지 않는다.** 전월세는 `roadnm`에 번지가 포함돼 있고, `umdCd`가 없으며, `cdealType`·`dealingGbn` 필드 자체가 없다
- **정제 필수:** 해제(`cdealType='O'`) 처리 → 직거래(`dealingGbn='직거래'`) 플래그 → 파생값 계산 시 직거래 제외
- (단지와 표시 그룹) 조합의 **25.21%는 최근 12개월 거래가 없다** (서울 25구에서 36개월간 등장한 조합 15,975개 중, 2026-09-05 측정). 판정 배지를 붙이지 않는다
- 표본을 볼 때 `numOfRows`를 크게 잡고 분포를 본다. **첫 페이지는 표본이 아니다**

## 보고 형식

판단 근거가 되는 사실 주장에는 등급을 붙인다. 코드와 설명문에는 붙이지 않는다.
[T] 도구 결과(커맨드+출력) [F] 파일(경로:줄) [K] 미검증 일반지식
[I] 추론(무엇을 결합했는지) [G] 제안이나 추측

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
