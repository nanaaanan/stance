import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { config } from '../config'
import { calculateAcquisitionCost, type CostPolicy } from './cost'

// 테스트용 설정은 고정
//   - 법정 값이 바뀌어 설정 파일을 고쳐도 계산 규칙의 테스트는 그대로 둠
const POLICY: CostPolicy = {
  acquisitionTax: {
    lowRatePercent: 1,
    lowUpToManwon: 60000,
    midFormula: {
      priceMultiplier: 2,
      priceDivisorManwon: 30000,
      minus: 3,
      roundDecimals: 4,
    },
    midUpToManwon: 90000,
    highRatePercent: 3,
    basis: '지방세법',
    effectiveDate: null,
  },
  localEducationTax: {
    acquisitionRateSharePercent: 50,
    ratePercent: 20,
    basis: '지방세법',
    effectiveDate: null,
  },
  ruralSpecialTax: {
    ratePercent: 0.2,
    appliesAboveExclusiveAreaM2: 85,
    basis: null,
    effectiveDate: null,
  },
  brokerageCap: {
    tiers: [
      { priceUnderManwon: 5000, ratePercent: 0.6, capManwon: 25 },
      { priceUnderManwon: 20000, ratePercent: 0.5, capManwon: 80 },
      { priceUnderManwon: 60000, ratePercent: 0.4, capManwon: null },
      { priceUnderManwon: 90000, ratePercent: 0.4, capManwon: null },
      { priceUnderManwon: 120000, ratePercent: 0.5, capManwon: null },
      { priceUnderManwon: 150000, ratePercent: 0.6, capManwon: null },
      { priceUnderManwon: null, ratePercent: 0.7, capManwon: null },
    ],
    basis: '조례',
    effectiveDate: '2022-12-30',
  },
}

function cost(priceManwon: number, exclusiveAreaM2 = 84.98) {
  return calculateAcquisitionCost({ priceManwon, exclusiveAreaM2 }, POLICY)
}

describe('취득세', () => {
  it.each([
    // 집값, 취득세
    [50000, 500],
    [60000, 600],
    [75000, 1500],
    [90000, 2700],
    [105000, 3150],
  ])('%i만원 -> %i만원', (price, expected) => {
    expect(cost(price).acquisitionTaxManwon).toBe(expected)
  })

  it('6억을 1만원 넘으면 중간 구간의 세율을 쓴다', () => {
    // 60001 x 2 / 30000 - 3 = 1.00007% -> 반올림하면 1%
    expect(cost(60001).acquisitionTaxManwon).toBe(601)
    // 61000 -> 1.0667% -> 1.07%, 61000 x 1.07% = 652.7
    expect(cost(61000).acquisitionTaxManwon).toBe(653)
  })

  it('중간 구간의 세율은 소수 넷째 자리까지 반올림한다', () => {
    // 7억 -> 1.6667% -> 1.67%, 70000 x 1.67% = 1169
    expect(cost(70000).acquisitionTaxManwon).toBe(1169)
    // 60075 -> 1.005%로 딱 절반이라 1.01%로 올림, 60075 x 1.01% = 606.76
    expect(cost(60075).acquisitionTaxManwon).toBe(607)
    // 60074 -> 1.00493% -> 1%, 60074 x 1% = 600.74
    expect(cost(60074).acquisitionTaxManwon).toBe(601)
  })

  it('9억을 1만원 넘으면 3%', () => {
    // 90001 x 3% = 2700.03
    expect(cost(90001).acquisitionTaxManwon).toBe(2701)
  })

  it('반올림 자릿수가 다르면 그 자리까지 반올림한다', () => {
    const policy: CostPolicy = {
      ...POLICY,
      acquisitionTax: {
        ...POLICY.acquisitionTax,
        midFormula: { ...POLICY.acquisitionTax.midFormula, roundDecimals: 5 },
      },
    }
    // 7억 -> 1.667%, 70000 x 1.667% = 1166.9
    expect(
      calculateAcquisitionCost(
        { priceManwon: 70000, exclusiveAreaM2: 84 },
        policy,
      ).acquisitionTaxManwon,
    ).toBe(1167)
  })
})

describe('지방교육세', () => {
  it.each([
    // 집값, 지방교육세 (취득세율의 10%)
    [50000, 50],
    [75000, 150],
    [105000, 315],
  ])('%i만원 -> %i만원', (price, expected) => {
    expect(cost(price).localEducationTaxManwon).toBe(expected)
  })

  it('만원 미만은 올린다', () => {
    // 70000 x 1.67% x 10% = 116.9
    expect(cost(70000).localEducationTaxManwon).toBe(117)
    // 90001 x 3% x 10% = 270.003
    expect(cost(90001).localEducationTaxManwon).toBe(271)
  })

  it('설정의 비율을 쓴다', () => {
    const policy: CostPolicy = {
      ...POLICY,
      localEducationTax: {
        ...POLICY.localEducationTax,
        acquisitionRateSharePercent: 100,
        ratePercent: 10,
      },
    }
    expect(
      calculateAcquisitionCost(
        { priceManwon: 50000, exclusiveAreaM2: 84 },
        policy,
      ).localEducationTaxManwon,
    ).toBe(50)
    expect(
      calculateAcquisitionCost(
        { priceManwon: 50000, exclusiveAreaM2: 84 },
        {
          ...policy,
          localEducationTax: { ...policy.localEducationTax, ratePercent: 20 },
        },
      ).localEducationTaxManwon,
    ).toBe(100)
  })
})

describe('농어촌특별세', () => {
  it.each([
    [84.98, 0],
    [85, 0],
    [85.01, 210],
    [114.5, 210],
  ])('전용 %f㎡ -> %i만원', (area, expected) => {
    expect(cost(105000, area).ruralSpecialTaxManwon).toBe(expected)
  })
})

describe('중개보수 상한', () => {
  it.each([
    // 집값, 상한
    [4999, 25], // 0.6%면 30이지만 한도액 25
    [4000, 24], // 한도액보다 작으면 요율대로
    [5000, 25], // 0.5%
    [16000, 80], // 0.5%가 한도액과 같음
    [19999, 80], // 0.5%면 100이지만 한도액 80
    [20000, 80], // 0.4%
    [50000, 200],
    [59999, 240], // 239.996 올림
    [60000, 240],
    [89999, 360],
    [90000, 450],
    [119999, 600],
    [120000, 720],
    [149999, 900],
    [150000, 1050],
    [300000, 2100],
  ])('%i만원 -> %i만원', (price, expected) => {
    expect(cost(price).brokerageFeeCapManwon).toBe(expected)
  })

  it('구간이 비어 있으면 거절', () => {
    expect(() =>
      calculateAcquisitionCost(
        { priceManwon: 50000, exclusiveAreaM2: 84 },
        {
          ...POLICY,
          brokerageCap: {
            ...POLICY.brokerageCap,
            tiers: [
              { priceUnderManwon: 100, ratePercent: 0.4, capManwon: null },
            ],
          },
        },
      ),
    ).toThrow('중개보수 구간')
  })
})

describe('합계', () => {
  it('10억 5000만원, 전용 84㎡', () => {
    expect(cost(105000)).toEqual({
      acquisitionTaxManwon: 3150,
      localEducationTaxManwon: 315,
      ruralSpecialTaxManwon: 0,
      brokerageFeeCapManwon: 525,
      totalManwon: 3990,
    })
  })

  it('10억 5000만원, 전용 114㎡는 농어촌특별세가 더해진다', () => {
    expect(cost(105000, 114).totalManwon).toBe(4200)
  })

  it('딱 떨어지는 값은 올라가지 않는다', () => {
    // 7억 1200만원의 세율은 1.75%, 71200 x 1.75% = 1246
    // 부동소수로 곱하면 1246.0000000000002가 되어 1247로 올라감
    expect(71200 * (175 / 10000)).toBeGreaterThan(1246)
    expect(cost(71200).acquisitionTaxManwon).toBe(1246)
  })
})

describe('잘못된 입력', () => {
  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    '집값이 %s이면 거절',
    (price) => {
      expect(() => cost(price)).toThrow('priceManwon')
    },
  )

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    '전용면적이 %s이면 거절',
    (area) => {
      expect(() => cost(50000, area)).toThrow('exclusiveAreaM2')
    },
  )
})

describe('속성', () => {
  const price = fc.oneof(
    fc.integer({ min: 1, max: 300000 }),
    fc.integer({ min: 1, max: 5_000_000 }),
  )
  const area = fc.constantFrom(59.9, 84.98, 85, 114.5)

  it('집값이 오르면 부대비용이 줄지 않는다', () => {
    fc.assert(
      fc.property(
        price,
        fc.integer({ min: 0, max: 50000 }),
        area,
        (base, extra, m2) =>
          cost(base + extra, m2).totalManwon >= cost(base, m2).totalManwon,
      ),
    )
  })

  it('항목은 모두 0 이상이고 합계는 항목의 합이다', () => {
    fc.assert(
      fc.property(price, area, (base, m2) => {
        const result = cost(base, m2)
        const items = [
          result.acquisitionTaxManwon,
          result.localEducationTaxManwon,
          result.ruralSpecialTaxManwon,
          result.brokerageFeeCapManwon,
        ]
        return (
          items.every((item) => Number.isInteger(item) && item >= 0) &&
          items.reduce((sum, item) => sum + item, 0) === result.totalManwon
        )
      }),
    )
  })

  it('취득세는 집값의 1% 이상 3% 이하에 올림 1만원을 넘지 않는다', () => {
    fc.assert(
      fc.property(price, (base) => {
        const tax = cost(base).acquisitionTaxManwon
        return tax * 100 >= base && (tax - 1) * 100 < base * 3
      }),
    )
  })
})

describe('실제 설정 파일', () => {
  it('고정한 테스트용 설정과 같은 값을 낸다', () => {
    const real = config.regulation.cost
    for (const priceManwon of [4999, 50000, 70000, 105000, 300000]) {
      for (const exclusiveAreaM2 of [84.98, 114.5]) {
        expect(
          calculateAcquisitionCost({ priceManwon, exclusiveAreaM2 }, real),
        ).toEqual(cost(priceManwon, exclusiveAreaM2))
      }
    }
  })
})
