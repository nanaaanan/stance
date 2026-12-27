import { supabase } from './client'

// 진행 중인 확인은 하나만
//   - 개발 모드의 StrictMode는 effect를 두 번 실행
//   - 화면 로드 때의 확인이 끝나기 전에 사용자가 저장 버튼을 누를 수 있음
//   - 두 실행이 모두 세션 없음을 읽으면 익명 계정이 2개 생성됨
let pending: Promise<boolean> | null = null

// 세션이 있거나 새로 발급했으면 true
//   - 끝난 뒤 다시 부르면 처음부터 다시 확인
//   - 실패한 뒤의 재시도가 이 길을 탐
export function ensureAnonymousSession(): Promise<boolean> {
  pending ??= issueAcrossTabs().finally(() => {
    pending = null
  })
  return pending
}

const LOCK_NAME = 'stance.anonymous-session'

// 탭 사이에서도 한 번에 하나만 확인
//   - 위의 pending은 탭마다 따로 있어 세션 없는 탭 두 개가 함께 열리면 계정이 2개 생성됨
//   - 잠금을 얻은 뒤에 세션을 읽으므로 뒤에 온 탭은 앞 탭이 발급한 세션을 봄
//   - 잠금 API가 없는 브라우저에서는 탭 안의 중복만 막음
async function issueAcrossTabs(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.locks) {
    return issue()
  }
  return await navigator.locks.request(LOCK_NAME, issue)
}

async function issue(): Promise<boolean> {
  let result = await supabase.auth.getSession()

  // 발급 조건은 오류 없이 세션 없음 하나
  // 오류를 세션 없음으로 처리하지 말 것
  //   - 통신 오류로 갱신 실패: SDK는 쿠키를 유지한 채 session: null과 error를 반환
  //   - 갱신 도중 다른 탭이 토큰 교체: 저장소에 유효한 세션이 있어도 session: null과 error를 반환
  //   - 위 두 경우에 새로 발급하면 기존 방문자의 세션을 덮어씀
  //   - 갱신 토큰이 거절된 경우는 SDK가 세션을 삭제하므로 재조회하면 오류 없이 세션 없음
  if (!result.data.session && result.error) {
    result = await supabase.auth.getSession()
  }

  if (result.data.session) {
    return true
  }

  if (result.error) {
    console.error('세션 확인 실패:', result.error.message)
    return false
  }

  const { error } = await supabase.auth.signInAnonymously()

  if (error) {
    // error.message를 화면에 쓰지 말 것
    //   - 내부 용어가 사용자에게 노출됨
    console.error('익명 세션 발급 실패:', error.message)
    return false
  }
  return true
}

// 이 브라우저의 세션만 지움
//   - scope를 빼지 말 것
//     - 기본값은 그 계정의 모든 기기에서 로그아웃
//   - 익명 세션 발급과 같은 잠금 안에서 실행
//     - 다른 탭이 그사이 발급한 새 세션을 늦게 끝난 로그아웃이 지우지 않게 함
//   - signOut의 오류로 성공을 판단하지 말 것
//     - 서버 요청이 실패해도 브라우저의 세션은 지워짐
//     - 토큰 갱신이 실패한 경우에는 오류와 함께 세션이 남음
//   - 세션이 실제로 없어졌으면 true
export async function signOutHere(): Promise<boolean> {
  const run = async () => {
    await supabase.auth.signOut({ scope: 'local' })
    const { data } = await supabase.auth.getSession()
    return data.session === null
  }
  if (typeof navigator === 'undefined' || !navigator.locks) return run()
  return await navigator.locks.request(LOCK_NAME, run)
}
