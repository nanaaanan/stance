'use client'

import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { writeDraft } from '@/components/onboarding/draft-storage'
import { Button } from '@/components/ui/button'
import { ViewpointSync } from '@/components/viewpoint-sync'
import { uploadViewpoint } from '@/components/viewpoint-upload'
import {
  parseDraft,
  withDirection,
  type SavedViewpoint,
} from '@/lib/domain/onboarding-draft'
import { LEAN_LABELS, type Lean } from '@/lib/domain/viewpoint'
import { DRAFT_CHANGE_EVENT, readDraftRaw, useViewpoint } from './use-viewpoint'

const OTHER: Record<Lean, Lean> = { residence: 'asset', asset: 'residence' }

export function ViewpointBanner({
  refreshOnChange = false,
}: {
  // 서버가 그린 화면이 관점을 쓰면 true
  //   - 관점이 서버에 올라간 뒤 화면을 다시 받아 옴
  refreshOnChange?: boolean
}) {
  const router = useRouter()
  const state = useViewpoint()
  const [saveFailed, setSaveFailed] = useState(false)
  const [uploadFailed, setUploadFailed] = useState(false)

  if (!state.read) {
    return (
      <div
        className="min-h-16 rounded-2xl bg-primary-soft md:min-h-[76px]"
        aria-hidden
      />
    )
  }
  const { draft } = state

  return (
    <>
      <ViewpointSync refreshOnUpload={refreshOnChange} />
      <ViewpointBannerView
        viewpoint={state.viewpoint}
        saveFailed={saveFailed}
        uploadFailed={uploadFailed}
        onSwitch={(direction) => {
          if (draft === null) return
          writeDraft(withDirection(draft, direction))
          // writeDraft는 쓰기 실패를 알리지 않아 다시 읽어 확인
          //   - 저장소가 가득 찼거나 막혀 있으면 값이 그대로 남음
          const written = parseDraft(readDraftRaw())
          const stored = written?.chosenDirection === direction
          setSaveFailed(!stored)
          window.dispatchEvent(new Event(DRAFT_CHANGE_EVENT))
          if (!stored) return
          // 브라우저에 쓴 값을 서버에도 올림
          //   - 다음에 화면을 열면 서버 값을 따르므로 실패를 알려야 함
          void uploadViewpoint(written).then((result) => {
            setUploadFailed(result === 'failed')
            if (result === 'ok' && refreshOnChange) router.refresh()
          })
        }}
      />
    </>
  )
}

export function ViewpointBannerView({
  viewpoint,
  saveFailed = false,
  uploadFailed = false,
  onSwitch,
}: {
  viewpoint: SavedViewpoint
  saveFailed?: boolean
  uploadFailed?: boolean
  onSwitch: (direction: Lean) => void
}) {
  return (
    <section
      aria-label="관점"
      className="rise flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl bg-primary-soft py-2.5 pr-3 pl-5 md:min-h-[76px] md:gap-x-4 md:px-5 md:py-4"
      style={{ '--i': 1 } as React.CSSProperties}
    >
      {viewpoint.kind === 'set' ? (
        <>
          <p className="min-w-24 flex-1 text-sm break-keep" aria-live="polite">
            지금{' '}
            <strong className="font-semibold">
              {LEAN_LABELS[viewpoint.direction]} 관점
            </strong>
            으로 보고 있습니다.
          </p>
          <Button
            variant="outline"
            className="shrink-0 bg-card px-3 hover:bg-grey-50 md:w-40 md:px-4"
            onClick={() => onSwitch(OTHER[viewpoint.direction])}
          >
            {LEAN_LABELS[OTHER[viewpoint.direction]]} 관점으로 전환
          </Button>
        </>
      ) : viewpoint.kind === 'choose' ? (
        <>
          <p className="min-w-24 flex-1 text-sm break-keep">
            어느 관점으로 볼지 골라 주세요.
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="shrink-0 bg-card px-3 hover:bg-grey-50 md:px-4"
              onClick={() => onSwitch('residence')}
            >
              {LEAN_LABELS.residence} 관점
            </Button>
            <Button
              variant="outline"
              className="shrink-0 bg-card px-3 hover:bg-grey-50 md:px-4"
              onClick={() => onSwitch('asset')}
            >
              {LEAN_LABELS.asset} 관점
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="min-w-24 flex-1 text-sm break-keep">
            아직 관점을 정하지 않았습니다.
          </p>
          <Link
            href="/onboarding"
            className="tap-area inline-flex items-center gap-0.5 text-sm font-semibold text-primary-soft-foreground"
          >
            관점 진단하기
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        </>
      )}
      {saveFailed ? (
        <p role="alert" className="w-full text-sm">
          브라우저에 관점을 저장하지 못했습니다.
        </p>
      ) : null}
      {uploadFailed ? (
        <p role="alert" className="w-full text-sm">
          바꾼 관점을 서버에 저장하지 못했습니다. 화면을 다시 열면 이전 관점으로
          보일 수 있습니다.
        </p>
      ) : null}
    </section>
  )
}
