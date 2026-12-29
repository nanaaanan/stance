'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { HelpTip } from '@/components/ui/help-tip'
import { ensureAnonymousSession } from '@/lib/supabase/anonymous-session'

type Outcome = 'ok' | 'no_candidates' | 'failed'

async function request(method: 'POST' | 'DELETE'): Promise<Outcome> {
  try {
    // 세션은 화면이 뜬 뒤에 발급되어 그 전에 누르면 아직 없을 수 있음
    if (!(await ensureAnonymousSession())) return 'failed'
    const response = await fetch('/api/demo-seed', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    if (response.ok) return 'ok'
    return response.status === 409 ? 'no_candidates' : 'failed'
  } catch {
    return 'failed'
  }
}

// 체험 데이터는 눌렀을 때만 넣음
//   - 화면에 들어오자마자 넣으면 나중에 직접 만든 기록과 섞임
export function DemoSeedButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  async function add() {
    setBusy(true)
    setOutcome(null)
    const result = await request('POST')
    setOutcome(result)
    if (result === 'ok') {
      // 목록이 다시 그려지면 이 버튼은 사라짐
      router.refresh()
      return
    }
    setBusy(false)
  }

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <HelpTip
        label="체험 데이터 안내"
        note="예시 표시가 붙은 저장 단지와 임장 기록이 내 목록에만 들어갑니다."
        className="flex w-full"
        outside
      >
        <Button
          variant="outline"
          size="lg"
          className="min-w-0 flex-1"
          disabled={busy}
          onClick={add}
        >
          {busy ? '넣는 중' : '체험 데이터로 둘러보기'}
        </Button>
      </HelpTip>
      {outcome === 'failed' ? (
        <p role="alert" className="text-sm">
          체험 데이터를 넣지 못했습니다. 잠시 뒤 다시 눌러 주세요.
        </p>
      ) : null}
      {outcome === 'no_candidates' ? (
        <p role="alert" className="text-sm">
          지금은 체험 데이터를 만들 수 없습니다.
        </p>
      ) : null}
    </div>
  )
}

export function ExampleNotice() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function remove() {
    setBusy(true)
    setFailed(false)
    const result = await request('DELETE')
    // 실패해도 목록을 다시 받음
    //   - 저장과 기록은 따로 지워져 한쪽만 지워졌을 수 있음
    router.refresh()
    if (result === 'ok') return
    setBusy(false)
    setFailed(true)
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-2xl bg-card px-5 py-4 text-sm">
      <p>
        예시 표시가 붙은 것은 체험용으로 넣은 것입니다. 지우면 고친 내용도 함께
        사라집니다.
      </p>
      <Button variant="outline" disabled={busy} onClick={remove}>
        {busy ? '지우는 중' : '예시 지우기'}
      </Button>
      {failed ? (
        <p role="alert" className="w-full">
          예시를 지우지 못했습니다. 잠시 뒤 다시 눌러 주세요.
        </p>
      ) : null}
    </div>
  )
}
