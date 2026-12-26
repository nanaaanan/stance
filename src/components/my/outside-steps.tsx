import { journey } from '@/lib/config'

// 단계와 법정 기한을 이 파일에 적지 말 것
//   - 출처는 config/journey.json 하나
const steps = journey.steps.map((step, index) => ({
  ...step,
  order: index + 1,
}))
const outsideSteps = steps.filter((step) => !step.byStance)
const names = new Map(steps.map((step) => [step.key, step]))

function LawLink({ basis, url }: { basis: string; url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="underline underline-offset-4"
    >
      {basis}
      <span className="sr-only"> (새 창)</span>
    </a>
  )
}

// 앱이 맡지 않는 단계
//   - 비워 두지 않고 법이 정한 기한과 근거를 적음
//   - 기한이 없는 단계에는 기한을 지어내지 않음
export function OutsideSteps() {
  return (
    <section
      aria-labelledby="my-outside"
      className="flex flex-col gap-4 rounded-lg border border-dashed border-muted-foreground/40 p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="my-outside" className="text-base font-semibold">
          {outsideSteps[0]?.name} 이후는 stance가 하지 않습니다
        </h2>
        <p className="text-sm text-muted-foreground">
          기한은 법이 정해 둡니다.
        </p>
      </div>
      {/* role="list"를 지우지 말 것
          - Tailwind 기본 스타일이 list-style을 없앰
          - Safari의 VoiceOver는 list-style이 없는 목록을 목록으로 읽지 않음 */}
      <ol role="list" className="flex flex-col gap-4">
        {outsideSteps.map((step) => (
          <li key={step.key} className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full border text-xs text-muted-foreground tabular-nums">
              {step.order}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5 text-sm">
              <p className="font-semibold">{step.name}</p>
              {step.duty !== null &&
              step.deadlineDays !== null &&
              step.deadlineFrom !== null ? (
                <p>
                  {step.deadlineFrom}부터{' '}
                  <span className="tabular-nums">{step.deadlineDays}</span>일
                  안에 {step.duty}
                </p>
              ) : null}
              {step.legalBasis !== null && step.officialUrl !== null ? (
                <p className="text-xs text-muted-foreground">
                  근거:{' '}
                  <LawLink basis={step.legalBasis} url={step.officialUrl} />
                </p>
              ) : null}
              {step.profession !== null ? (
                <p className="text-xs text-muted-foreground">
                  관련 자격: {step.profession}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {journey.orderRules.map((rule) => {
        const first = names.get(rule.first)
        const then = names.get(rule.then)
        if (first === undefined || then === undefined) return null
        return (
          <p key={`${rule.first}-${rule.then}`} className="text-sm">
            순서: {first.name} 먼저, {then.name} 다음. {first.name}의 기한은{' '}
            {rule.until}입니다.{' '}
            <span className="text-xs text-muted-foreground">
              근거: <LawLink basis={rule.legalBasis} url={rule.officialUrl} />
            </span>
          </p>
        )
      })}
    </section>
  )
}
