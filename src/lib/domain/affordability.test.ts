import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { config } from '../config'
import {
  closestOver,
  describeVerdict,
  judgeAffordability,
  priceCeilings,
  type Verdict,
  type VerdictInput,
} from './affordability'
import { calculateAcquisitionCost } from './cost'
import { isValidCeilings } from './search-query'

// 기대값을 숫자로 적지 않고 부대비용 함수로 구함
//   - 법정 값이 바뀌어도 판정 규칙의 테스트는 그대로 둠
const POLICY = config.regulation.cost
const BOUNDARY = POLICY.ruralSpecialTax.appliesAboveExclusiveAreaM2

function total(priceManwon: number, areaM2: number): number {
  return (
    priceManwon +
    calculateAcquisitionCost({ priceManwon, exclusiveAreaM2: areaM2 }, POLICY)
      .totalManwon
  )
}

function group(over: Partial<VerdictInput>): VerdictInput {
  return {
    budgetManwon: 100000,
    validCount: 5,
    minPriceManwon: 80000,
    maxPriceManwon: 90000,
    minAreaM2: 59.9,
    maxAreaM2: 59.9,
    ...over,
  }
}

const budgets = fc.integer({ min: 1, max: 300000 })
const prices = fc.integer({ min: 1, max: 300000 })

describe('가격 상한', () => {
  it('상한의 총액은 예산 안이고 1만원 더 비싸면 예산을 넘는다', () => {
    fc.assert(
      fc.property(budgets, (budget) => {
        const ceilings = priceCeilings(budget, POLICY)
        for (const [ceiling, area] of [
          [ceilings.upToBoundary, BOUNDARY],
          [ceilings.aboveBoundary, BOUNDARY + 1],
        ]) {
          if (ceiling > 0)
            expect(total(ceiling, area)).toBeLessThanOrEqual(budget)
          expect(total(ceiling + 1, area)).toBeGreaterThan(budget)
        }
      }),
    )
  })

  it('조회 조건이 받는 꼴이고 넓은 면적의 상한이 더 크지 않다', () => {
    fc.assert(
      fc.property(budgets, (budget) => {
        const ceilings = priceCeilings(budget, POLICY)
        expect(isValidCeilings(ceilings)).toBe(true)
        expect(ceilings.boundaryAreaM2).toBe(BOUNDARY)
      }),
    )
  })

  it('넓은 면적은 농어촌특별세만큼 상한이 낮다', () => {
    const ceilings = priceCeilings(100000, POLICY)
    expect(ceilings.aboveBoundary).toBeLessThan(ceilings.upToBoundary)
  })

  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    '예산이 %s이면 상한은 0이다',
    (budget) => {
      expect(priceCeilings(budget, POLICY)).toEqual({
        boundaryAreaM2: BOUNDARY,
        upToBoundary: 0,
        aboveBoundary: 0,
      })
    },
  )

  it('1만원짜리 집도 못 사는 예산이면 상한은 0이다', () => {
    expect(priceCeilings(1, POLICY).upToBoundary).toBe(0)
  })
})

describe('판정', () => {
  it('최고가의 총액이 예산과 같으면 여유다', () => {
    const budgetManwon = total(90000, 59.9)
    expect(judgeAffordability(group({ budgetManwon }), POLICY)).toEqual({
      kind: 'comfortable',
    })
  })

  it('최고가의 총액에 1만원 모자라면 일부 가능이다', () => {
    const budgetManwon = total(90000, 59.9) - 1
    expect(judgeAffordability(group({ budgetManwon }), POLICY)).toEqual({
      kind: 'partial',
    })
  })

  it('최저가의 총액이 예산과 같으면 일부 가능이다', () => {
    const budgetManwon = total(80000, 59.9)
    expect(judgeAffordability(group({ budgetManwon }), POLICY)).toEqual({
      kind: 'partial',
    })
  })

  it('최저가의 총액에 1만원 모자라면 초과이고 차이는 1만원이다', () => {
    const budgetManwon = total(80000, 59.9) - 1
    expect(judgeAffordability(group({ budgetManwon }), POLICY)).toEqual({
      kind: 'over',
      gapManwon: 1,
      gapIsLowerBound: false,
    })
  })

  it('집값만 보면 예산 안이어도 부대비용을 더해 넘으면 초과다', () => {
    const verdict = judgeAffordability(
      group({ budgetManwon: 80000, minPriceManwon: 80000 }),
      POLICY,
    )
    expect(verdict.kind).toBe('over')
  })

  it('최저가와 최고가가 같으면 일부 가능은 나오지 않는다', () => {
    fc.assert(
      fc.property(budgets, prices, (budgetManwon, price) => {
        const verdict = judgeAffordability(
          group({ budgetManwon, minPriceManwon: price, maxPriceManwon: price }),
          POLICY,
        )
        expect(['comfortable', 'over']).toContain(verdict.kind)
      }),
    )
  })

  it('경계를 넘는 면적은 농어촌특별세를 더해 판정한다', () => {
    const budgetManwon = total(90000, 59.9)
    const verdict = judgeAffordability(
      group({ budgetManwon, minAreaM2: 114.5, maxAreaM2: 114.5 }),
      POLICY,
    )
    expect(verdict.kind).toBe('partial')
  })

  it('면적이 경계와 같으면 농어촌특별세가 없다', () => {
    const budgetManwon = total(90000, BOUNDARY)
    const verdict = judgeAffordability(
      group({ budgetManwon, minAreaM2: BOUNDARY, maxAreaM2: BOUNDARY }),
      POLICY,
    )
    expect(verdict.kind).toBe('comfortable')
  })

  it.each([null, 0, -1])(
    '유효 거래가 %s건이면 판정하지 않는다',
    (validCount) => {
      expect(judgeAffordability(group({ validCount }), POLICY)).toEqual({
        kind: 'no_trade',
      })
    },
  )

  it.each<Partial<VerdictInput>>([
    { minPriceManwon: null },
    { maxPriceManwon: null },
    { minPriceManwon: 0 },
    { maxPriceManwon: 8000.5 },
    { minAreaM2: null },
    { maxAreaM2: null },
    { minAreaM2: 0 },
    { maxAreaM2: Number.NaN },
    { budgetManwon: 1000.5 },
  ])('값이 %o이면 판정 불가다', (over) => {
    expect(judgeAffordability(group(over), POLICY)).toEqual({
      kind: 'undecided',
    })
  })
})

describe('경계에 걸친 그룹', () => {
  const spanning = { minAreaM2: 84.9, maxAreaM2: 85.3 }

  it('세금이 적은 쪽으로도 최저가가 예산을 넘으면 초과이고 차이는 하한이다', () => {
    const budgetManwon = total(80000, BOUNDARY) - 10
    expect(
      judgeAffordability(group({ ...spanning, budgetManwon }), POLICY),
    ).toEqual({ kind: 'over', gapManwon: 10, gapIsLowerBound: true })
  })

  it('세금이 많은 쪽으로도 최고가가 예산 안이면 여유다', () => {
    const budgetManwon = total(90000, BOUNDARY + 1)
    expect(
      judgeAffordability(group({ ...spanning, budgetManwon }), POLICY).kind,
    ).toBe('comfortable')
  })

  it('최고가가 세금에 따라 결론이 달라지면 판정하지 않는다', () => {
    const budgetManwon = total(90000, BOUNDARY + 1) - 1
    expect(
      judgeAffordability(group({ ...spanning, budgetManwon }), POLICY).kind,
    ).toBe('undecided')
  })

  it('최저가는 어느 쪽으로도 예산 안이고 최고가는 어느 쪽으로도 넘으면 일부 가능이다', () => {
    const budgetManwon = total(80000, BOUNDARY + 1)
    expect(
      judgeAffordability(group({ ...spanning, budgetManwon }), POLICY).kind,
    ).toBe('partial')
  })

  it('최저가가 세금에 따라 결론이 달라지면 판정하지 않는다', () => {
    const budgetManwon = total(80000, BOUNDARY + 1) - 1
    expect(
      judgeAffordability(group({ ...spanning, budgetManwon }), POLICY).kind,
    ).toBe('undecided')
  })
})

// 조회의 묶음과 카드의 판정이 어긋나면 예산 안 묶음에 초과 카드가 섞임
describe('조회 상한과 판정의 일치', () => {
  const areas = fc.constantFrom(
    { minAreaM2: 59.9, maxAreaM2: 59.9 },
    { minAreaM2: 84.9, maxAreaM2: BOUNDARY },
    { minAreaM2: 84.9, maxAreaM2: 85.3 },
    { minAreaM2: 85.1, maxAreaM2: 114.5 },
  )

  it('최저가가 상한 이하인 그룹만 초과가 아니다', () => {
    fc.assert(
      fc.property(
        budgets,
        prices,
        fc.integer({ min: 0, max: 50000 }),
        areas,
        (budgetManwon, minPriceManwon, spread, area) => {
          const ceilings = priceCeilings(budgetManwon, POLICY)
          const verdict = judgeAffordability(
            group({
              ...area,
              budgetManwon,
              minPriceManwon,
              maxPriceManwon: minPriceManwon + spread,
            }),
            POLICY,
          )
          const spans = area.minAreaM2 <= BOUNDARY && area.maxAreaM2 > BOUNDARY
          const overLine =
            area.minAreaM2 > BOUNDARY
              ? ceilings.aboveBoundary
              : ceilings.upToBoundary
          expect(verdict.kind === 'over').toBe(minPriceManwon > overLine)
          if (spans && minPriceManwon > ceilings.aboveBoundary) {
            expect(['over', 'undecided']).toContain(verdict.kind)
          }
        },
      ),
    )
  })
})

describe('판정 문구', () => {
  it('배지 이름은 여유, 일부 가능, 초과 셋이다', () => {
    expect(describeVerdict({ kind: 'comfortable' }).badge).toBe('여유')
    expect(describeVerdict({ kind: 'partial' }).badge).toBe('일부 가능')
    expect(
      describeVerdict({ kind: 'over', gapManwon: 1, gapIsLowerBound: false })
        .badge,
    ).toBe('초과')
  })

  it('판정하지 않은 경우는 배지가 없고 이유를 말한다', () => {
    const undecided = describeVerdict({ kind: 'undecided' })
    const noTrade = describeVerdict({ kind: 'no_trade' })
    expect(undecided.badge).toBeNull()
    expect(undecided.message).toContain('면적에 따라 세금이 달라져')
    expect(noTrade.badge).toBeNull()
    expect(noTrade.message).toContain('최근 1년간 거래가 없어')
  })

  it('여유와 일부 가능의 문장', () => {
    expect(describeVerdict({ kind: 'comfortable' }).message).toBe(
      '모두 현재 예산 범위 내 안정적으로 들어옵니다',
    )
    expect(describeVerdict({ kind: 'partial' }).message).toBe(
      '예산 범위에 일부 가능합니다. 층수와 향, 발코니 확장 유무에 따라 판단이 달라집니다',
    )
  })

  it('초과는 넘는 금액을 말한다', () => {
    expect(
      describeVerdict({
        kind: 'over',
        gapManwon: 13200,
        gapIsLowerBound: false,
      }).message,
    ).toBe(
      '가장 저렴한 층의 실거래 거래 내역도 예산을 1억 3200만원 초과하는 구간입니다',
    )
  })

  it('차이가 하한이면 이상이라고 말한다', () => {
    expect(
      describeVerdict({ kind: 'over', gapManwon: 500, gapIsLowerBound: true })
        .message,
    ).toBe(
      '가장 저렴한 층의 실거래 거래 내역도 예산을 500만원 이상 초과하는 구간입니다',
    )
  })
})

describe('차이가 작은 곳 고르기', () => {
  const over = (gapManwon: number): Verdict => ({
    kind: 'over',
    gapManwon,
    gapIsLowerBound: false,
  })

  it('초과만 차이가 작은 순서로 고른다', () => {
    expect(
      closestOver(
        [
          { verdict: over(300), value: 'c' },
          { verdict: { kind: 'partial' }, value: 'x' },
          { verdict: over(100), value: 'a' },
          { verdict: over(200), value: 'b' },
          { verdict: { kind: 'no_trade' }, value: 'y' },
        ],
        2,
      ),
    ).toEqual(['a', 'b'])
  })

  it('차이가 같으면 받은 순서를 지킨다', () => {
    expect(
      closestOver(
        [
          { verdict: over(100), value: 'first' },
          { verdict: over(100), value: 'second' },
        ],
        5,
      ),
    ).toEqual(['first', 'second'])
  })

  it('개수가 0 이하면 비어 있다', () => {
    expect(closestOver([{ verdict: over(1), value: 'a' }], 0)).toEqual([])
    expect(closestOver([{ verdict: over(1), value: 'a' }], -1)).toEqual([])
  })
})
