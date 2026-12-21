import type { ErrorEvent, Exception, StackFrame } from '@sentry/nextjs'

export const HIDDEN_MESSAGE = '[가림]'

// 외부 오류 수집 서비스로 보내기 직전에 이벤트를 다시 만드는 함수
//   - 남길 칸만 옮겨 적는 방식
//   - 지울 칸을 고르는 방식으로 바꾸지 말 것
//   - SDK가 새 칸을 더해도 여기서 옮기지 않으면 나가지 않음
// 보내지 않는 것
//   - 오류 메시지 (계산 함수의 오류에는 입력 금액이 들어 있음)
//   - 요청의 헤더, 쿠키, 본문, 주소의 쿼리
//   - 사용자 정보, 직전 행동 기록, 지역 변수, 소스 코드 줄
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    environment: event.environment,
    release: event.release,
    dist: event.dist,
    sdk: event.sdk,
    // 스택의 줄 번호를 원본 파일로 되돌리는 데 쓰는 값
    debug_meta: event.debug_meta,
    exception: event.exception && {
      values: event.exception.values?.map(scrubException),
    },
    request: event.request?.url
      ? { url: pagePath(event.request.url) }
      : undefined,
    contexts: {
      browser: event.contexts?.browser,
      os: event.contexts?.os,
      runtime: event.contexts?.runtime,
    },
  }
}

function scrubException(exception: Exception): Exception {
  return {
    type: safeType(exception.type),
    value: HIDDEN_MESSAGE,
    mechanism: exception.mechanism && {
      type: exception.mechanism.type,
      handled: exception.mechanism.handled,
    },
    stacktrace: exception.stacktrace && {
      frames: exception.stacktrace.frames?.map(scrubFrame),
    },
  }
}

function scrubFrame(frame: StackFrame): StackFrame {
  return {
    filename: frame.filename && withoutQuery(frame.filename),
    abs_path: frame.abs_path && withoutQuery(frame.abs_path),
    function: frame.function,
    module: frame.module,
    lineno: frame.lineno,
    colno: frame.colno,
    in_app: frame.in_app,
    debug_id: frame.debug_id,
  }
}

// 오류 이름은 코드가 붙이는 식별자 모양일 때만 보냄
//   - name에 값을 넣어 던진 오류는 이름으로 값이 나감
function safeType(type: string | undefined): string | undefined {
  if (type === undefined) return undefined
  return /^[A-Za-z][A-Za-z0-9_]{0,59}$/.test(type) ? type : 'Error'
}

function withoutQuery(url: string): string {
  return url.split(/[?#]/)[0]
}

// 경로의 숫자와 uuid 조각은 :id로 바꿈
//   - 사용자의 기록 id가 주소로 나가지 않게 함
function pagePath(url: string): string {
  return withoutQuery(url)
    .split('/')
    .map((part) => (ID_SEGMENT.test(part) ? ':id' : part))
    .join('/')
}

const ID_SEGMENT =
  /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
