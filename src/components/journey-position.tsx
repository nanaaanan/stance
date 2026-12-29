import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { journey } from '@/lib/config'
import {
  STANCE_STEP_KEYS,
  type JourneyPosition as Position,
  type StanceStepKey,
} from '@/lib/domain/journey'

// 단계 이름을 이 파일에 적지 말 것
//   - 출처는 config/journey.json 하나
const STEP_NAMES = Object.fromEntries(
  journey.steps.map((step) => [step.key, step.name]),
)

// 여정의 지금 위치
//   - 위치는 사용자가 체크한 값이 아닌 앱이 가진 상태에서 계산한 것을 받음
//   - details는 단계 아래에 붙일 그 사람의 값
//     - 줄을 나눌 곳에는 줄바꿈 글자를 넣음
export function JourneyPosition({
  headingId,
  position,
  details,
  children,
}: {
  headingId: string
  position: Position
  details: Partial<Record<StanceStepKey, string>>
  children?: ReactNode
}) {
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-5 rounded-3xl bg-card p-5 md:p-7"
    >
      <h2 id={headingId} className="sr-only">
        지금 위치
      </h2>
      {/* role="list"를 지우지 말 것
          - Tailwind 기본 스타일이 list-style을 없앰
          - Safari의 VoiceOver는 list-style이 없는 목록을 목록으로 읽지 않음 */}
      <ol role="list" className="grid grid-cols-4 gap-2 text-center text-sm">
        {STANCE_STEP_KEYS.map((key, index) => {
          const isCurrent = position.current === key
          const isDone = position.done[key]
          return (
            <li
              key={key}
              aria-current={isCurrent ? 'step' : undefined}
              className="flex flex-col items-center gap-1.5"
            >
              <span
                className={
                  isCurrent
                    ? 'flex size-8 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground'
                    : 'flex size-8 items-center justify-center rounded-full bg-muted font-semibold text-sub-foreground'
                }
              >
                {isDone ? <Check aria-hidden className="size-4" /> : index + 1}
              </span>
              <span className={isCurrent ? 'font-bold' : 'font-medium'}>
                {STEP_NAMES[key]}
                {isDone ? <span className="sr-only"> 완료</span> : null}
              </span>
              <span className="min-h-5 text-xs whitespace-pre-line text-muted-foreground tabular-nums">
                {isCurrent ? '지금 여기' : (details[key] ?? '')}
              </span>
            </li>
          )
        })}
      </ol>
      {children}
    </section>
  )
}
