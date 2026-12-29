'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback } from 'react'
import { Snackbar } from '@/components/ui/snackbar'

// 임장기록에서 넘어왔는데 저장한 단지가 없을 때의 알림
//   - 닫히면 주소에서 표시를 지움. 남겨 두면 새로 고칠 때마다 다시 뜸
export function SaveFirstNotice() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const clear = useCallback(() => {
    const next = new URLSearchParams(params)
    next.delete('notice')
    const query = next.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [router, pathname, params])
  return (
    <Snackbar onClose={clear}>
      단지를 저장하면 임장 기록을 쓸 수 있습니다.
    </Snackbar>
  )
}
