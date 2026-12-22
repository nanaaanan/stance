import 'server-only'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

// 쿠키를 읽지 않는 익명 클라이언트
//   - 캐시되는 함수 안에서는 요청의 쿠키를 읽을 수 없음
//   - 누구에게나 같은 공개 데이터를 읽을 때만 쓸 것
//   - 로그인한 사용자의 행은 이 클라이언트로 읽을 수 없음
export function createPublicClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
}
