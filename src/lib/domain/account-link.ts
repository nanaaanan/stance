// 그 구글 계정이 이미 다른 사용자에 이어져 있을 때 Supabase가 주는 오류 코드
const IDENTITY_EXISTS = 'identity_already_exists'

// linked는 지금의 익명 사용자에 구글을 이은 것
// switch는 묻지 않고 그 구글 계정의 사용자로 갈아타는 것
// confirm은 갈아타기 전에 두고 가는 기록을 알리고 묻는 것
export type LinkOutcome = 'linked' | 'switch' | 'confirm' | 'failed'

// 잇기를 시도한 결과로 다음에 할 일을 가림
//   - errorCode가 null이면 이은 것
//   - 이 기기에 저장과 기록이 하나도 없을 때만 묻지 않고 갈아탐
//     - 수를 읽지 못했으면 있다고 보고 물음
export function afterLinkAttempt(
  errorCode: string | null,
  savedCount: number | null,
  visitCount: number | null,
): LinkOutcome {
  if (errorCode === null) return 'linked'
  if (errorCode !== IDENTITY_EXISTS) return 'failed'
  return savedCount === 0 && visitCount === 0 ? 'switch' : 'confirm'
}

// 구글에는 해시를 보내고 Supabase에는 원문을 보냄
//   - Supabase가 원문을 같은 방식으로 해시해 구글 토큰 안의 값과 견줌
//   - 소문자 16진수가 아니면 맞지 않음
export async function hashNonce(nonce: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(nonce),
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

export function newNonce(): string {
  return btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))),
  )
}
