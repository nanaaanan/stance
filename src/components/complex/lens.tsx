'use client'

import type { ReactNode } from 'react'
import { useViewpoint } from '@/components/search/use-viewpoint'
import {
  INDICATOR_ORDER,
  type IndicatorKey,
} from '@/lib/domain/complex-indicators'
import type { Lean } from '@/lib/domain/viewpoint'

// 저장된 관점
//   - 관점을 정하지 않았거나 아직 읽지 못했으면 null
function useLean(): Lean | null {
  const state = useViewpoint()
  return state.read && state.viewpoint.kind === 'set'
    ? state.viewpoint.direction
    : null
}

// 같은 값을 관점에 따라 다르게 읽어 주는 한 줄
//   - 관점이 없으면 값만 보이고 이 줄은 비움
export function LensNote({ notes }: { notes: Record<Lean, string> }) {
  return <LensNoteView notes={notes} lean={useLean()} />
}

export function LensNoteView({
  notes,
  lean,
}: {
  notes: Record<Lean, string>
  lean: Lean | null
}) {
  return lean === null ? null : <p className="text-sm">{notes[lean]}</p>
}

// 지표를 관점의 순서대로 늘어놓음
//   - 없는 지표는 건너뜀
export function LensOrder({
  items,
}: {
  items: Partial<Record<IndicatorKey, ReactNode>>
}) {
  return <LensOrderView items={items} lean={useLean()} />
}

export function LensOrderView({
  items,
  lean,
}: {
  items: Partial<Record<IndicatorKey, ReactNode>>
  lean: Lean | null
}) {
  return (
    <ul className="divide-y divide-border">
      {INDICATOR_ORDER[lean ?? 'residence'].map((key) =>
        items[key] ? (
          <li
            key={key}
            className="flex flex-col gap-1.5 py-5 first:pt-0 last:pb-0"
          >
            {items[key]}
          </li>
        ) : null,
      )}
    </ul>
  )
}
