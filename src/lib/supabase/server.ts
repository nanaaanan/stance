import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { Database } from '@/types/database.types'

// 서버 전용
//   - 요청마다 새로 만들 것
//   - 모듈 변수에 담아 재사용하면 사용자 간 세션이 섞임
export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          // 서버 컴포넌트에서는 쿠키를 쓸 수 없어 예외가 남
          //   - 토큰 갱신은 proxy가 맡으므로 여기서는 넘어감
          //   - Route Handler에서는 그대로 써짐
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            )
          } catch {}
        },
      },
    },
  )
}
