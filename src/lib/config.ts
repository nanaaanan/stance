import { z } from 'zod'
import assumptionsJson from '../../config/assumptions.json'
import districtsJson from '../../config/districts.json'
import journeyJson from '../../config/journey.json'
import marketJson from '../../config/market.json'
import regulationJson from '../../config/regulation.json'
import { STANCE_STEP_KEYS } from './domain/journey'

// 정책 설정 파일을 읽는 유일한 통로
//   - JSON을 직접 import하면 검증을 건너뜀
//   - 값이 잘못 적혀도 계산은 오류 없이 틀린 금액을 내므로 읽는 자리에서 막음

const comment = z.array(z.string())
const percent = z.number().min(0).max(100)
// LTV와 DSR 상한 전용
//   - 40을 0.4로 적는 실수를 걸러냄
//   - 정수만 받음
//   - 한도 계산이 정수 나눗셈으로 1만원까지 정확해야 함
//   - 0.2% 같은 세율에는 쓰지 않음
const wholePercent = z.int().min(1).max(100)
// 세율과 요율 전용
//   - 부대비용 계산이 소수 둘째 자리까지만 읽음
//   - 그보다 잘게 적은 값은 조용히 반올림되므로 여기서 막음
const ratePercent = percent.refine(
  (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-9,
  '소수 둘째 자리까지만 적을 수 있음',
)
const manwon = z.int().positive()
const date = z.iso.date()

// 구간 표 공통 규칙
//   - 경계가 오름차순
//   - 마지막 구간만 경계가 null (그 위 전부)
function isAscendingWithOpenEnd(bounds: (number | null)[]): boolean {
  const last = bounds.length - 1
  return bounds.every((bound, i) => {
    if (i === last) return bound === null
    if (bound === null) return false
    const prev = i === 0 ? 0 : bounds[i - 1]
    return prev !== null && bound > prev
  })
}

// 취득세 중간 구간의 세율 (반올림 전)
function midRatePercent(
  tax: {
    midFormula: {
      priceMultiplier: number
      priceDivisorManwon: number
      minus: number
    }
  },
  priceManwon: number,
): number {
  const { priceMultiplier, priceDivisorManwon, minus } = tax.midFormula
  return (priceManwon * priceMultiplier) / priceDivisorManwon - minus
}

// 나눗셈 결과를 비교하므로 부동소수 오차만큼은 같은 값으로 봄
function isSameRate(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9
}

const TIER_MESSAGE = '구간 경계는 오름차순이고 마지막 구간만 null이어야 함'

const amountCapTier = z.strictObject({
  priceUpToManwon: manwon.nullable(),
  capManwon: manwon,
})

const brokerageTier = z.strictObject({
  priceUnderManwon: manwon.nullable(),
  ratePercent,
  capManwon: manwon.nullable(),
})

const regulationSchema = z.strictObject({
  _comment: comment,
  loan: z.strictObject({
    zone: z.strictObject({
      name: z.string().min(1),
      kind: z.string().min(1),
      basis: z.string().min(1),
      effectiveDate: date,
    }),
    ltv: z
      .strictObject({
        generalPercent: wholePercent,
        generalBasis: z.string().min(1),
        generalEffectiveDate: date,
        firstHomePercent: wholePercent,
        firstHomeBasis: z.string().min(1),
        firstHomeEffectiveDate: date,
      })
      .refine((ltv) => ltv.firstHomePercent >= ltv.generalPercent, {
        path: ['firstHomePercent'],
        message: '생애최초 LTV는 우대이므로 일반 LTV보다 작을 수 없음',
      }),
    amountCap: z.strictObject({
      tiers: z
        .array(amountCapTier)
        .min(1)
        .refine(
          (tiers) =>
            isAscendingWithOpenEnd(tiers.map((t) => t.priceUpToManwon)),
          TIER_MESSAGE,
        ),
      basis: z.string().min(1),
      effectiveDate: date,
    }),
    dsr: z.strictObject({
      limitPercent: wholePercent,
      basis: z.string().min(1),
      effectiveDate: date,
    }),
    stressRate: z
      .strictObject({
        percent,
        periodStart: date,
        periodEnd: date,
        basis: z.string().min(1),
        effectiveDate: date,
      })
      .refine((s) => s.periodStart <= s.periodEnd, {
        path: ['periodEnd'],
        message: '적용 기간의 끝이 시작보다 앞임',
      }),
    maxTerm: z.strictObject({
      years: z.int().positive(),
      basis: z.string().min(1),
      effectiveDate: date,
    }),
  }),
  cost: z.strictObject({
    acquisitionTax: z
      .strictObject({
        lowRatePercent: ratePercent,
        lowUpToManwon: manwon,
        midFormula: z.strictObject({
          priceMultiplier: z.int().positive(),
          priceDivisorManwon: manwon,
          minus: z.int(),
          // 세율을 소수로 적었을 때 남기는 자릿수
          //   - 2보다 작으면 1%와 3%가 같은 값으로 뭉개짐
          //   - 10을 넘으면 계산에 쓰는 10의 거듭제곱이 정확한 정수가 아님
          roundDecimals: z.int().min(2).max(10),
        }),
        midUpToManwon: manwon,
        highRatePercent: ratePercent,
        basis: z.string().min(1),
        effectiveDate: date.nullable(),
      })
      .refine((t) => t.lowUpToManwon < t.midUpToManwon, {
        path: ['midUpToManwon'],
        message: '중간 구간의 끝이 낮은 구간의 끝보다 커야 함',
      })
      // 법정 산식은 두 경계에서 양옆 세율과 이어짐
      //   - 산식의 숫자를 잘못 옮기면 경계에서 세율이 끊기므로 여기서 드러남
      .refine(
        (t) =>
          isSameRate(midRatePercent(t, t.lowUpToManwon), t.lowRatePercent) &&
          isSameRate(midRatePercent(t, t.midUpToManwon), t.highRatePercent),
        {
          path: ['midFormula'],
          message:
            '중간 구간 산식이 양 끝에서 낮은 세율, 높은 세율과 이어져야 함',
        },
      ),
    localEducationTax: z.strictObject({
      acquisitionRateSharePercent: ratePercent,
      ratePercent,
      basis: z.string().min(1),
      effectiveDate: date.nullable(),
    }),
    ruralSpecialTax: z.strictObject({
      ratePercent,
      appliesAboveExclusiveAreaM2: z.number().positive(),
      basis: z.string().min(1).nullable(),
      effectiveDate: date.nullable(),
    }),
    brokerageCap: z.strictObject({
      tiers: z
        .array(brokerageTier)
        .min(1)
        .refine(
          (tiers) =>
            isAscendingWithOpenEnd(tiers.map((t) => t.priceUnderManwon)),
          TIER_MESSAGE,
        ),
      basis: z.string().min(1),
      effectiveDate: date,
    }),
  }),
})

const marketSchema = z.strictObject({
  _comment: comment,
  _source: z.string().min(1),
  mortgageRate: z.strictObject({
    product: z.string().min(1),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    publishedDate: date,
    // 0은 받지 않음
    //   - 발표된 적 없는 값. 빈 칸을 0으로 채운 실수로 봄
    ratePercent: z.number().positive().max(100),
    preliminary: z.boolean(),
  }),
})

const assumptionsSchema = z.strictObject({
  _comment: comment,
  termYears: z.int().positive(),
  repayment: z.literal('equal_payment'),
  rateType: z.literal('variable'),
  walkMetersPerMinute: z.int().positive(),
  stressScenario: z.strictObject({
    priceDropPercent: z.number().positive().lt(100),
    rateRisePercentPoint: z.number().positive(),
  }),
})

export type Regulation = z.infer<typeof regulationSchema>
export type Market = z.infer<typeof marketSchema>
export type Assumptions = z.infer<typeof assumptionsSchema>

export type Config = {
  regulation: Regulation
  market: Market
  assumptions: Assumptions
}

function parseFile<T>(name: string, schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw)
  if (!result.success) {
    throw new Error(
      `config/${name} 검증 실패\n${z.prettifyError(result.error)}`,
    )
  }
  return result.data
}

// 파일 셋을 함께 받는 이유
//   - 가정한 만기가 규제 만기를 넘는지는 두 파일을 같이 봐야 알 수 있음
export function loadConfig(raw: {
  regulation: unknown
  market: unknown
  assumptions: unknown
}): Config {
  const regulation = parseFile(
    'regulation.json',
    regulationSchema,
    raw.regulation,
  )
  const market = parseFile('market.json', marketSchema, raw.market)
  const assumptions = parseFile(
    'assumptions.json',
    assumptionsSchema,
    raw.assumptions,
  )

  const maxYears = regulation.loan.maxTerm.years
  if (assumptions.termYears > maxYears) {
    throw new Error(
      `config/assumptions.json 검증 실패\ntermYears ${assumptions.termYears}가 규제 만기 ${maxYears}년을 넘음`,
    )
  }

  return { regulation, market, assumptions }
}

// 모듈을 불러오는 순간 검증
//   - 잘못된 설정은 빌드와 서버 시작에서 드러남
export const config = loadConfig({
  regulation: regulationJson,
  market: marketJson,
  assumptions: assumptionsJson,
})

const lawUrl = z.url().startsWith('https://www.law.go.kr/')

const journeyStep = z
  .strictObject({
    key: z.string().min(1),
    name: z.string().min(1),
    byStance: z.boolean(),
    duty: z.string().min(1).nullable(),
    deadlineDays: z.int().positive().nullable(),
    deadlineFrom: z.string().min(1).nullable(),
    legalBasis: z.string().min(1).nullable(),
    effectiveDate: date.nullable(),
    officialUrl: lawUrl.nullable(),
    profession: z.string().min(1).nullable(),
  })
  // 의무, 기한, 기산점, 조문, 확인처는 한 묶음
  //   - 기한만 있고 조문이 없는 단계는 근거 없는 숫자가 화면에 나감
  .refine(
    (step) =>
      new Set(
        [
          step.duty,
          step.deadlineDays,
          step.deadlineFrom,
          step.legalBasis,
          step.officialUrl,
        ].map((value) => value === null),
      ).size === 1,
    '의무, 기한, 기산점, 조문, 확인처는 모두 있거나 모두 없어야 함',
  )
  // 앱이 맡는 단계에는 법정 의무를 적지 않음
  .refine(
    (step) =>
      !step.byStance || (step.duty === null && step.profession === null),
    '앱이 맡는 단계에는 의무와 담당 직역을 적을 수 없음',
  )

const journeySchema = z
  .strictObject({
    _comment: comment,
    _source: z.string().min(1),
    steps: z.array(journeyStep).min(1),
    orderRules: z.array(
      z.strictObject({
        first: z.string().min(1),
        then: z.string().min(1),
        until: z.string().min(1),
        legalBasis: z.string().min(1),
        effectiveDate: date.nullable(),
        officialUrl: lawUrl,
      }),
    ),
  })
  .refine(
    (journey) =>
      new Set(journey.steps.map((step) => step.key)).size ===
      journey.steps.length,
    { path: ['steps'], message: '단계의 key가 겹침' },
  )
  // 앱이 맡는 단계가 앞에 이어져 있어야 함
  //   - 화면이 두 구간을 따로 그리면서 번호는 배열 위치에서 계산
  .refine(
    (journey) => {
      const firstOutside = journey.steps.findIndex((step) => !step.byStance)
      return (
        firstOutside === -1 ||
        journey.steps.slice(firstOutside).every((step) => !step.byStance)
      )
    },
    { path: ['steps'], message: '앱이 맡는 단계는 앞쪽에 이어져 있어야 함' },
  )
  // 앱이 맡는 단계의 key와 순서는 위치 계산 코드와 같아야 함
  //   - 어긋나면 화면의 단계 이름이 비거나 지도와 위치 표시의 순서가 달라짐
  .refine(
    (journey) => {
      const keys = journey.steps
        .filter((step) => step.byStance)
        .map((step) => step.key)
      return (
        keys.length === STANCE_STEP_KEYS.length &&
        keys.every((key, index) => key === STANCE_STEP_KEYS[index])
      )
    },
    {
      path: ['steps'],
      message: `앱이 맡는 단계는 ${STANCE_STEP_KEYS.join(', ')} 순서여야 함`,
    },
  )
  // 순서 규칙은 배열의 순서와 같은 방향이어야 함
  .refine(
    (journey) => {
      const keys = journey.steps.map((step) => step.key)
      return journey.orderRules.every((rule) => {
        const first = keys.indexOf(rule.first)
        const then = keys.indexOf(rule.then)
        return first !== -1 && then !== -1 && first < then
      })
    },
    {
      path: ['orderRules'],
      message: '순서 규칙의 두 단계가 steps에 있고 first가 앞이어야 함',
    },
  )

export type Journey = z.infer<typeof journeySchema>

export function loadJourney(raw: unknown): Journey {
  return parseFile('journey.json', journeySchema, raw)
}

export const journey = loadJourney(journeyJson)

// 수집 스크립트와 같은 파일을 읽음
//   - 구 목록을 코드에 따로 적으면 수집 대상과 화면의 구가 어긋남
const districtsSchema = z.object({
  districts: z
    .array(
      z.object({
        code: z.string().regex(/^\d{5}$/),
        name: z.string().min(1),
      }),
    )
    .min(1)
    .refine(
      (list) => new Set(list.map((d) => d.code)).size === list.length,
      '구 코드가 겹침',
    ),
})

export type District = z.infer<typeof districtsSchema>['districts'][number]

export function loadDistricts(raw: unknown): District[] {
  return parseFile('districts.json', districtsSchema, raw).districts
}

export const districts = loadDistricts(districtsJson)
