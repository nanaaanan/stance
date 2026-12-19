'use client'

import { useEffect } from 'react'
import { ensureAnonymousSession } from '@/lib/supabase/anonymous-session'

// 방문 즉시 익명 세션 발급. 로그인 버튼을 먼저 요구하지 않음
//   - 나중에 linkIdentity('google') 로 승격해도 user id 유지
//   - 익명 상태에서 쌓인 데이터가 승격 뒤에도 그대로 남음
//
// 루트 레이아웃에 합치지 말 것
//   - 레이아웃에 'use client' 를 붙이면 헤더, 푸터까지 브라우저 번들에 포함
export function AuthBootstrap() {
  useEffect(() => {
    void ensureAnonymousSession()
  }, [])

  return null
}
