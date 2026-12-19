import { z } from 'zod'
import assumptionsJson from '../../config/assumptions.json'
import marketJson from '../../config/market.json'
import regulationJson from '../../config/regulation.json'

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
