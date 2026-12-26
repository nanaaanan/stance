// 사용자마다 다른 응답
//   - 중간 캐시가 한 사용자의 값을 다른 사용자에게 주면 안 됨
export const NO_STORE = { 'Cache-Control': 'no-store' }

export function fail(error: string, status: number): Response {
  return Response.json({ error }, { status, headers: NO_STORE })
}

// 다른 사이트가 방문자의 쿠키로 이 주소를 부르는 것을 막음
//   - 본문 형식이 JSON이 아니면 거절
//   - 폼이나 text/plain으로 보내는 요청은 브라우저가 사전 확인 없이 쿠키와 함께 보냄
//   - Origin이 있는데 이 서버의 주소와 다르면 거절
export function isSameOriginJson(request: Request): boolean {
  const contentType = request.headers.get('content-type') ?? ''
  if (contentType.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return false
  }
  const origin = request.headers.get('origin')
  if (origin === null) return true
  try {
    return new URL(origin).host === request.headers.get('host')
  } catch {
    return false
  }
}
