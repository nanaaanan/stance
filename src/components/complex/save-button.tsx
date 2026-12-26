'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { ComplexKey } from '@/lib/domain/my-list'
import { ensureAnonymousSession } from '@/lib/supabase/anonymous-session'

async function request(
  method: 'POST' | 'DELETE',
  key: ComplexKey,
): Promise<boolean> {
  try {
    // 세션은 화면이 뜬 뒤에 발급되어 그 전에 누르면 아직 없을 수 있음
    if (!(await ensureAnonymousSession())) return false
    const response = await fetch('/api/saved', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aptSeq: key.aptSeq, groupId: key.groupId }),
    })
    return response.ok
  } catch {
    return false
  }
}

// 단지와 표시그룹 하나를 저장하거나 저장을 풂
//   - 다른 곳을 가리키게 되면 key를 바꿔 새로 그릴 것
//     - 앞에서 누른 결과가 다른 곳의 버튼에 남음
export function SaveButton({
  target,
  initialSaved,
  saveLabel,
  showListLink = false,
  refreshOnChange = false,
}: {
  target: ComplexKey
  // 저장 여부를 읽지 못했으면 null
  //   - 저장 전으로 보임
  //   - 이미 저장한 곳을 다시 저장해도 한 행
  initialSaved: boolean | null
  saveLabel: string
  showListLink?: boolean
  // 서버가 그린 목록 안에 있으면 true
  refreshOnChange?: boolean
}) {
  const router = useRouter()
  const [saved, setSaved] = useState(initialSaved === true)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function toggle() {
    setBusy(true)
    setFailed(false)
    const ok = await request(saved ? 'DELETE' : 'POST', target)
    setBusy(false)
    if (!ok) {
      setFailed(true)
      return
    }
    setSaved(!saved)
    if (refreshOnChange) router.refresh()
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button
        variant={saved ? 'outline' : 'default'}
        aria-pressed={saved}
        disabled={busy}
        onClick={toggle}
      >
        {saved ? '저장 풀기' : saveLabel}
      </Button>
      {saved && showListLink ? (
        <Link
          href="/my"
          className="tap-area text-sm underline underline-offset-4"
        >
          저장한 단지 보기
        </Link>
      ) : null}
      {failed ? (
        <p role="alert" className="w-full text-sm">
          {saved
            ? '저장을 풀지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
            : '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'}
        </p>
      ) : null}
    </div>
  )
}
