'use client'

import Link from 'next/link'
import { writeDraft } from '@/components/onboarding/draft-storage'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  parseDraft,
  withDirection,
  type SavedViewpoint,
} from '@/lib/domain/onboarding-draft'
import { LEAN_LABELS, type Lean } from '@/lib/domain/viewpoint'
import { DRAFT_CHANGE_EVENT, readDraftRaw, useViewpoint } from './use-viewpoint'

const OTHER: Record<Lean, Lean> = { residence: 'asset', asset: 'residence' }

export function ViewpointBanner() {
  const state = useViewpoint()
  const [saveFailed, setSaveFailed] = useState(false)

  if (!state.read) {
    return <div className="h-[58px] rounded-lg border" aria-hidden />
  }
  const { draft } = state

  return (
    <ViewpointBannerView
      viewpoint={state.viewpoint}
      saveFailed={saveFailed}
      onSwitch={(direction) => {
        if (draft === null) return
        writeDraft(withDirection(draft, direction))
        // writeDraft는 쓰기 실패를 알리지 않아 다시 읽어 확인
        //   - 저장소가 가득 찼거나 막혀 있으면 값이 그대로 남음
        const written = parseDraft(readDraftRaw())
        setSaveFailed(written?.chosenDirection !== direction)
        window.dispatchEvent(new Event(DRAFT_CHANGE_EVENT))
      }}
    />
  )
}

export function ViewpointBannerView({
  viewpoint,
  saveFailed = false,
  onSwitch,
}: {
  viewpoint: SavedViewpoint
  saveFailed?: boolean
  onSwitch: (direction: Lean) => void
}) {
  return (
    <section
      aria-label="관점"
      className="flex min-h-[58px] flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border px-4 py-3"
    >
      {viewpoint.kind === 'set' ? (
        <>
          <p className="text-sm" aria-live="polite">
            지금{' '}
            <strong className="font-semibold">
              {LEAN_LABELS[viewpoint.direction]} 관점
            </strong>
            으로 보고 있습니다.
          </p>
          <Button
            variant="outline"
            onClick={() => onSwitch(OTHER[viewpoint.direction])}
          >
            {LEAN_LABELS[OTHER[viewpoint.direction]]} 관점으로 전환
          </Button>
        </>
      ) : viewpoint.kind === 'choose' ? (
        <>
          <p className="text-sm">어느 관점으로 볼지 골라 주세요.</p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onSwitch('residence')}>
              {LEAN_LABELS.residence} 관점
            </Button>
            <Button variant="outline" onClick={() => onSwitch('asset')}>
              {LEAN_LABELS.asset} 관점
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm">아직 관점을 정하지 않았습니다.</p>
          <Link
            href="/onboarding"
            className="tap-area text-sm font-medium underline underline-offset-4"
          >
            관점 진단하기
          </Link>
        </>
      )}
      {saveFailed ? (
        <p role="alert" className="w-full text-sm">
          브라우저에 관점을 저장하지 못했습니다.
        </p>
      ) : null}
    </section>
  )
}
