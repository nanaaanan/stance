import type { ExhaustiveDataCollection } from '@sentry/nextjs'
import { scrubEvent } from './domain/error-report'

// 브라우저와 서버가 함께 쓰는 초기화 값
//   - server-only 모듈을 import하지 말 것
//   - 브라우저 번들에도 들어가는 파일

// 자동 수집은 전부 끔
//   - SDK의 기본값은 요청 본문, 쿠키, 지역 변수까지 수집
//   - satisfies를 지우지 말 것
//   - SDK가 수집 항목을 더하면 타입 검사가 실패해 여기서 끄게 됨
const dataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 0,
} satisfies ExhaustiveDataCollection

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN

export const errorReportOptions = {
  dsn,
  // 주소가 없거나 개발 서버이면 아무것도 보내지 않음
  enabled: Boolean(dsn) && process.env.NODE_ENV === 'production',
  dataCollection,
  // 오류 직전의 콘솔 출력, 요청, 클릭 기록을 남기지 않음
  //   - 콘솔 출력과 요청 주소에 입력값이 실릴 수 있음
  maxBreadcrumbs: 0,
  beforeBreadcrumb: () => null,
  beforeSend: scrubEvent,
  sendClientReports: false,
}
