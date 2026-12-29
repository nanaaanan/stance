import { ChevronRight } from 'lucide-react'
import { journey } from '@/lib/config'

// 단계 이름과 순서를 이 파일에 적지 말 것
//   - 출처는 config/journey.json 하나
//   - 예산 결과 화면, 저장 목록 화면의 지도가 같은 파일을 읽음
//   - 번호는 배열 위치에서 계산. JSON 에 번호 필드 없음
const steps = journey.steps.map((step, index) => ({
  ...step,
  order: index + 1,
}))
const stanceSteps = steps.filter((step) => step.byStance)
const outsideSteps = steps.filter((step) => !step.byStance)

const CAPTIONS: Record<string, string | undefined> = {
  viewpoint: '왜 사나',
  budget: '얼마까지 가능한가',
  search: '그 안의 단지',
  visit: '가서 본다',
}

const STANCE_START_KEY = 'viewpoint'
const USUAL_START_KEY = 'search'

export function JourneyMap() {
  return (
    <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
      <section
        aria-labelledby="journey-stance"
        className="rounded-3xl bg-surface p-5 md:p-8"
      >
        <h2
          id="journey-stance"
          className="text-lg font-bold text-foreground md:text-xl"
        >
          stance가 함께 갑니다
        </h2>
        {/* role="list" 를 지우지 말 것
            - Tailwind 기본 스타일이 list-style 을 없앰
            - Safari 의 VoiceOver 는 list-style 이 없는 목록을 목록으로 읽지 않음 */}
        <ol role="list" className="mt-5 grid gap-2.5 md:grid-cols-2">
          {stanceSteps.map((step) => (
            <li
              key={step.key}
              className="flex min-h-18 flex-wrap items-center gap-x-3.5 gap-y-1 rounded-2xl bg-card px-4 py-3.5 md:content-start"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-grey-800 text-sm font-bold text-white">
                {step.order}
              </span>
              <span className="flex flex-col">
                <span className="text-base font-bold">{step.name}</span>
                <span className="text-sm text-muted-foreground">
                  {CAPTIONS[step.key]}
                </span>
              </span>
              {step.key === STANCE_START_KEY ? (
                <p className="basis-full rounded-lg bg-ok-soft px-3 py-1.5 text-center text-xs font-semibold text-ok-soft-foreground">
                  stance는 여기서 시작합니다
                </p>
              ) : null}
              {step.key === USUAL_START_KEY ? (
                <p className="basis-full rounded-lg bg-grey-100 px-3 py-1.5 text-center text-xs font-semibold text-grey-700">
                  대부분의 앱은 여기서 시작합니다
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-labelledby="journey-outside"
        className="rounded-3xl bg-surface p-5 md:p-8"
      >
        <h2
          id="journey-outside"
          className="text-lg font-bold text-sub-foreground md:text-xl"
        >
          여기부터는
        </h2>
        <ol
          role="list"
          className="mt-5 flex flex-wrap items-center gap-x-1 gap-y-3 lg:flex-col lg:items-start"
        >
          {outsideSteps.map((step, index) => (
            <li key={step.key} className="flex items-center gap-1 lg:gap-2.5">
              {index > 0 ? (
                <ChevronRight
                  aria-hidden
                  className="size-4 text-muted-foreground lg:hidden"
                />
              ) : null}
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-card text-xs font-semibold text-muted-foreground">
                {step.order}
              </span>
              <span className="text-sm font-medium text-sub-foreground">
                {step.name}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-5 text-sm break-keep text-muted-foreground">
          중개사, 법무사, 세무사와 진행하는 단계입니다.
          <br />
          기한은 법이 정합니다.
        </p>
      </section>
    </div>
  )
}
