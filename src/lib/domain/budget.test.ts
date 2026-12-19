import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { config } from '../config'
import { MAX_MANWON } from './budget-input'
import {
  annualRepaymentFactor,
  calculateBudget,
  loanPolicyFrom,
  type BudgetInput,
  type LoanPolicy,
} from './budget'

// 테스트용 설정은 고정
//   - 실제 설정 파일을 쓰면 금리를 갱신할 때마다 기댓값이 깨짐
const POLICY: LoanPolicy = {
  generalLtvPercent: 40,
  firstHomeLtvPercent: 70,
  amountCapTiers: [
    { priceUpToManwon: 150000, capManwon: 60000 },
    { priceUpToManwon: 250000, capManwon: 40000 },
    { priceUpToManwon: null, capManwon: 20000 },
  ],
  dsrLimitPercent: 40,
  stressRatePercent: 3,
  stressPeriodStart: '2026-07-01',
  stressPeriodEnd: '2026-12-31',
  mortgageRatePercent: 5,
  termYears: 30,
}

function input(change: Partial<BudgetInput> = {}): BudgetInput {
  return {
    cashManwon: 30000,
    incomeManwon: 10000,
    existingDebtManwon: 0,
    firstHome: false,
    asOf: '2026-12-19',
    ...change,
  }
}

// 상환표를 달마다 굴려 첫 12개월에 내는 돈을 구함
//   - 구현의 식을 다시 쓰지 않는 기댓값
//   - 월 상환액은 마지막 달에 잔액이 0이 되는 값을 이분법으로 찾음
function firstYearRepayment(
  loan: number,
  ratePercent: number,
  years: number,
): number {
  const monthlyRate = ratePercent / 100 / 12
  const months = years * 12
  const balanceAfter = (payment: number) => {
    let balance = loan
    for (let i = 0; i < months; i += 1) {
      balance = balance * (1 + monthlyRate) - payment
    }
    return balance
  }
  let low = 0
  let high = loan * (1 + monthlyRate)
  for (let i = 0; i < 200; i += 1) {
    const mid = (low + high) / 2
    if (balanceAfter(mid) > 0) low = mid
    else high = mid
  }
  return high * 12
}

// 다달이 낼 수 있는 돈으로 만기 안에 다 갚는지 상환표를 굴려 확인
//   - 구현의 계수 식을 쓰지 않는 판정
function repaysInTerm(
  loan: number,
  monthlyBudget: number,
  ratePercent: number,
  years: number,
): boolean {
  const monthlyRate = ratePercent / 100 / 12
  let balance = loan
  for (let i = 0; i < years * 12; i += 1) {
    balance = balance * (1 + monthlyRate) - monthlyBudget
  }
  return balance <= 0
}

// 집값 하나를 막는 제약을 직접 검사
//   - 대출이 0이면 DSR은 따지지 않음
function blockers(
  price: number,
  given: BudgetInput,
  policy: LoanPolicy,
): { cap: boolean; ltv: boolean; dsr: boolean } {
  const loan = Math.max(0, price - given.cashManwon)
  const ltvPercent = given.firstHome
    ? policy.firstHomeLtvPercent
    : policy.generalLtvPercent
  const tier = policy.amountCapTiers.find(
    (t) => t.priceUpToManwon === null || price <= t.priceUpToManwon,
  )
  const yearlyRoom =
    (given.incomeManwon * policy.dsrLimitPercent) / 100 -
    given.existingDebtManwon
  return {
    cap: tier === undefined || loan > tier.capManwon,
    ltv: loan * 100 > price * ltvPercent,
    dsr:
      loan > 0 &&
      !repaysInTerm(
        loan,
        yearlyRoom / 12,
        policy.mortgageRatePercent + policy.stressRatePercent,
        policy.termYears,
      ),
  }
}

function isAffordable(
  price: number,
  given: BudgetInput,
  policy: LoanPolicy,
): boolean {
  const blocked = blockers(price, given, policy)
  return !blocked.cap && !blocked.ltv && !blocked.dsr
}

describe('annualRepaymentFactor', () => {
  it('상환표를 달마다 굴린 값과 같다', () => {
    expect(annualRepaymentFactor(8, 30) * 10000).toBeCloseTo(
      firstYearRepayment(10000, 8, 30),
      6,
    )
    expect(annualRepaymentFactor(4.98, 20) * 10000).toBeCloseTo(
      firstYearRepayment(10000, 4.98, 20),
      6,
    )
  })
})

describe('calculateBudget 걸린 제약', () => {
  it('현금이 적으면 LTV에 걸린다', () => {
    expect(calculateBudget(input(), POLICY)).toEqual({
      maxPriceManwon: 50000,
      loanManwon: 20000,
      bindingConstraint: 'ltv',
      stressRateInPeriod: true,
    })
  })

  it('생애최초는 LTV가 풀려 DSR에 걸린다', () => {
    const result = calculateBudget(input({ firstHome: true }), POLICY)
    expect(result.bindingConstraint).toBe('dsr')
    expect(result.maxPriceManwon).toBe(30000 + result.loanManwon)

    // 연간 상환 여력은 소득 1억의 40%인 4000만원
    const loan = result.loanManwon
    expect(firstYearRepayment(loan, 8, 30)).toBeLessThanOrEqual(4000)
    expect(firstYearRepayment(loan + 1, 8, 30)).toBeGreaterThan(4000)
  })

  it('생애최초이고 소득이 충분하면 금액 한도 6억에 걸린다', () => {
    expect(
      calculateBudget(input({ firstHome: true, incomeManwon: 20000 }), POLICY),
    ).toMatchObject({
      maxPriceManwon: 90000,
      loanManwon: 60000,
      bindingConstraint: 'amount_cap',
    })
  })

  it('생애최초이고 현금이 적으면 생애최초 LTV에 걸린다', () => {
    expect(
      calculateBudget(
        input({ firstHome: true, cashManwon: 15000, incomeManwon: 20000 }),
        POLICY,
      ),
    ).toMatchObject({
      maxPriceManwon: 50000,
      loanManwon: 35000,
      bindingConstraint: 'first_home_ltv',
    })
  })

  it('구간 끝에서 멈추면 금액 한도에 걸린 것이다', () => {
    // 15억 1만원짜리 집은 한도가 4억으로 줄어 현금 10억으로는 못 삼
    expect(
      calculateBudget(
        input({ cashManwon: 100000, incomeManwon: 20000 }),
        POLICY,
      ),
    ).toMatchObject({
      maxPriceManwon: 150000,
      loanManwon: 50000,
      bindingConstraint: 'amount_cap',
    })
  })

  it('현금이 많으면 위 구간의 한도로 계산한다', () => {
    expect(
      calculateBudget(
        input({ cashManwon: 120000, incomeManwon: 20000 }),
        POLICY,
      ),
    ).toMatchObject({
      maxPriceManwon: 160000,
      loanManwon: 40000,
      bindingConstraint: 'amount_cap',
    })
    expect(
      calculateBudget(
        input({ cashManwon: 400000, incomeManwon: 20000 }),
        POLICY,
      ),
    ).toMatchObject({
      maxPriceManwon: 420000,
      loanManwon: 20000,
      bindingConstraint: 'amount_cap',
    })
  })

  it('기존 원리금이 상환 여력을 다 쓰면 대출이 0이고 DSR에 걸린다', () => {
    expect(
      calculateBudget(
        input({ incomeManwon: 5000, existingDebtManwon: 2000 }),
        POLICY,
      ),
    ).toMatchObject({
      maxPriceManwon: 30000,
      loanManwon: 0,
      bindingConstraint: 'dsr',
    })
    expect(
      calculateBudget(
        input({ incomeManwon: 5000, existingDebtManwon: 2001 }),
        POLICY,
      ),
    ).toMatchObject({ loanManwon: 0, bindingConstraint: 'dsr' })
  })

  it('소득이 0이면 대출이 0이다', () => {
    expect(calculateBudget(input({ incomeManwon: 0 }), POLICY)).toMatchObject({
      maxPriceManwon: 30000,
      loanManwon: 0,
      bindingConstraint: 'dsr',
    })
  })

  it('현금이 0이면 살 수 있는 집이 없고 LTV에 걸린다', () => {
    expect(calculateBudget(input({ cashManwon: 0 }), POLICY)).toMatchObject({
      maxPriceManwon: 0,
      loanManwon: 0,
      bindingConstraint: 'ltv',
    })
  })
})

describe('calculateBudget 제약이 같은 값으로 겹칠 때', () => {
  // DSR 대출은 딱 떨어지는 수가 아님
  //   - 먼저 계산해 두고 금액 한도와 현금을 그 값에 맞춤
  const dsrLoan = calculateBudget(input({ firstHome: true }), POLICY).loanManwon

  it('금액 한도와 DSR이 같으면 금액 한도', () => {
    const policy: LoanPolicy = {
      ...POLICY,
      amountCapTiers: [{ priceUpToManwon: null, capManwon: dsrLoan }],
    }
    expect(
      calculateBudget(input({ firstHome: true }), policy).bindingConstraint,
    ).toBe('amount_cap')
  })

  it('LTV와 DSR이 같으면 LTV', () => {
    // LTV 50%면 LTV로 살 수 있는 집값이 현금의 2배
    const policy: LoanPolicy = { ...POLICY, generalLtvPercent: 50 }
    expect(
      calculateBudget(input({ cashManwon: dsrLoan }), policy),
    ).toMatchObject({
      maxPriceManwon: dsrLoan * 2,
      bindingConstraint: 'ltv',
    })
  })

  it('금액 한도와 LTV가 같으면 금액 한도', () => {
    const policy: LoanPolicy = { ...POLICY, generalLtvPercent: 50 }
    expect(
      calculateBudget(
        input({ cashManwon: 60000, incomeManwon: 50000 }),
        policy,
      ),
    ).toMatchObject({
      maxPriceManwon: 120000,
      bindingConstraint: 'amount_cap',
    })
  })

  it('구간 끝에서 멈췄어도 위 구간의 한도가 넉넉하면 실제로 막는 제약을 말한다', () => {
    const wideTiers = (end: number) => [
      { priceUpToManwon: end, capManwon: 60000 },
      { priceUpToManwon: null, capManwon: 60000 },
    ]
    expect(
      calculateBudget(input(), {
        ...POLICY,
        generalLtvPercent: 100,
        amountCapTiers: wideTiers(30000 + dsrLoan),
      }),
    ).toMatchObject({
      maxPriceManwon: 30000 + dsrLoan,
      bindingConstraint: 'dsr',
    })
    expect(
      calculateBudget(input({ incomeManwon: 50000 }), {
        ...POLICY,
        amountCapTiers: wideTiers(50000),
      }),
    ).toMatchObject({ maxPriceManwon: 50000, bindingConstraint: 'ltv' })
  })

  it('1만원 더 비싼 집이 구간의 끝이면 그 구간의 한도로 본다', () => {
    const policy: LoanPolicy = {
      ...POLICY,
      generalLtvPercent: 100,
      amountCapTiers: [
        { priceUpToManwon: 30000 + dsrLoan + 1, capManwon: 60000 },
        { priceUpToManwon: null, capManwon: 100 },
      ],
    }
    expect(calculateBudget(input(), policy)).toMatchObject({
      maxPriceManwon: 30000 + dsrLoan,
      bindingConstraint: 'dsr',
    })
  })

  it('1만원 더 빌려도 금액 한도와 같으면 금액 한도가 막은 것이 아니다', () => {
    const policy: LoanPolicy = { ...POLICY, generalLtvPercent: 50 }
    expect(
      calculateBudget(
        input({ cashManwon: 59999, incomeManwon: 50000 }),
        policy,
      ),
    ).toMatchObject({ maxPriceManwon: 119998, bindingConstraint: 'ltv' })
  })

  it('1만원 더 비싼 집이 LTV로 살 수 있는 값과 같으면 LTV가 막은 것이 아니다', () => {
    const policy: LoanPolicy = { ...POLICY, generalLtvPercent: 50 }
    expect(
      calculateBudget(input({ cashManwon: dsrLoan + 1 }), policy),
    ).toMatchObject({
      maxPriceManwon: dsrLoan * 2 + 1,
      bindingConstraint: 'dsr',
    })
  })

  it('구간 끝에서 DSR과 위 구간의 한도가 함께 막으면 금액 한도', () => {
    const policy: LoanPolicy = {
      ...POLICY,
      generalLtvPercent: 100,
      amountCapTiers: [
        { priceUpToManwon: 30000 + dsrLoan, capManwon: 60000 },
        { priceUpToManwon: null, capManwon: 100 },
      ],
    }
    expect(calculateBudget(input(), policy)).toMatchObject({
      maxPriceManwon: 30000 + dsrLoan,
      bindingConstraint: 'amount_cap',
    })
  })
})

describe('calculateBudget 스트레스 금리 적용 기간', () => {
  it.each([
    ['2026-06-30', false],
    ['2026-07-01', true],
    ['2026-12-31', true],
    ['2027-01-01', false],
  ])('%s -> %s', (asOf, expected) => {
    expect(calculateBudget(input({ asOf }), POLICY).stressRateInPeriod).toBe(
      expected,
    )
  })

  it('기간 밖이어도 같은 금액을 낸다', () => {
    const inside = calculateBudget(input({ firstHome: true }), POLICY)
    const outside = calculateBudget(
      input({ firstHome: true, asOf: '2027-01-01' }),
      POLICY,
    )
    expect(outside.maxPriceManwon).toBe(inside.maxPriceManwon)
  })
})

describe('calculateBudget 설정에 따른 변화', () => {
  it('LTV가 100이면 LTV로는 막히지 않는다', () => {
    const policy: LoanPolicy = { ...POLICY, generalLtvPercent: 100 }
    expect(calculateBudget(input({ cashManwon: 0 }), policy)).toMatchObject({
      bindingConstraint: 'dsr',
    })
  })

  it('스트레스 금리가 오르면 DSR 대출이 줄어든다', () => {
    const base = calculateBudget(input({ firstHome: true }), POLICY)
    const stressed = calculateBudget(input({ firstHome: true }), {
      ...POLICY,
      stressRatePercent: 4,
    })
    expect(stressed.loanManwon).toBeLessThan(base.loanManwon)
  })

  it('DSR 상한이 오르면 DSR 대출이 늘어난다', () => {
    const base = calculateBudget(input({ firstHome: true }), POLICY)
    const relaxed = calculateBudget(input({ firstHome: true }), {
      ...POLICY,
      dsrLimitPercent: 50,
    })
    expect(relaxed.loanManwon).toBeGreaterThan(base.loanManwon)
  })
})

describe('calculateBudget 잘못된 입력', () => {
  it.each([
    ['cashManwon', -1],
    ['cashManwon', 1.5],
    ['incomeManwon', -1],
    ['incomeManwon', Number.NaN],
    ['existingDebtManwon', -1],
    ['existingDebtManwon', Number.POSITIVE_INFINITY],
    ['cashManwon', 10_000_000],
    ['incomeManwon', 10_000_000],
    ['existingDebtManwon', 10_000_000],
  ] as const)('%s가 %s이면 거절', (name, value) => {
    expect(() => calculateBudget(input({ [name]: value }), POLICY)).toThrow(
      name,
    )
  })

  it.each(['', '2026-12', '20261219', '2026-12-19T00:00:00', 'x2026-12-19'])(
    '기준일이 %j이면 거절',
    (asOf) => {
      expect(() => calculateBudget(input({ asOf }), POLICY)).toThrow('asOf')
    },
  )
})

describe('calculateBudget 속성', () => {
  const manwon = fc.integer({ min: 0, max: MAX_MANWON })
  // 소득과 원리금은 DSR이 실제로 걸리는 범위에 몰아서 뽑음
  //   - 전 범위에서 고르게 뽑으면 거의 전부 금액 한도에 걸려 DSR 분기를 못 봄
  const income = fc.oneof(fc.integer({ min: 0, max: 30000 }), manwon)
  const debt = fc.oneof(fc.integer({ min: 0, max: 5000 }), manwon)
  const cash = fc.oneof(fc.integer({ min: 0, max: 500000 }), manwon)
  const anyCase = fc.record({
    cashManwon: cash,
    incomeManwon: income,
    existingDebtManwon: debt,
    firstHome: fc.boolean(),
    asOf: fc.constant('2026-12-19'),
  })
  // 대출을 받으면서 DSR에 걸리는 경우
  //   - 위 생성기만으로는 드물게 나옴
  const dsrCase = fc.record({
    cashManwon: fc.integer({ min: 20000, max: 100000 }),
    incomeManwon: fc.integer({ min: 1000, max: 8000 }),
    existingDebtManwon: fc.integer({ min: 0, max: 300 }),
    firstHome: fc.constant(true),
    asOf: fc.constant('2026-12-19'),
  })
  const given = fc.oneof(anyCase, dsrCase)
  const more = fc.integer({ min: 0, max: 100000 })

  it('소득이 늘면 검토 가능한 금액이 줄지 않는다', () => {
    fc.assert(
      fc.property(given, more, (base, extra) => {
        const before = calculateBudget(base, POLICY)
        const after = calculateBudget(
          {
            ...base,
            incomeManwon: Math.min(MAX_MANWON, base.incomeManwon + extra),
          },
          POLICY,
        )
        return after.maxPriceManwon >= before.maxPriceManwon
      }),
    )
  })

  it('현금이 늘면 검토 가능한 금액이 줄지 않는다', () => {
    fc.assert(
      fc.property(given, more, (base, extra) => {
        const before = calculateBudget(base, POLICY)
        const after = calculateBudget(
          {
            ...base,
            cashManwon: Math.min(MAX_MANWON, base.cashManwon + extra),
          },
          POLICY,
        )
        return after.maxPriceManwon >= before.maxPriceManwon
      }),
    )
  })

  it('기존 원리금이 늘면 검토 가능한 금액이 늘지 않는다', () => {
    fc.assert(
      fc.property(given, more, (base, extra) => {
        const before = calculateBudget(base, POLICY)
        const after = calculateBudget(
          {
            ...base,
            existingDebtManwon: Math.min(
              MAX_MANWON,
              base.existingDebtManwon + extra,
            ),
          },
          POLICY,
        )
        return after.maxPriceManwon <= before.maxPriceManwon
      }),
    )
  })

  it('생애최초이면 아닐 때보다 작지 않다', () => {
    fc.assert(
      fc.property(given, (base) => {
        const general = calculateBudget({ ...base, firstHome: false }, POLICY)
        const firstHome = calculateBudget({ ...base, firstHome: true }, POLICY)
        return firstHome.maxPriceManwon >= general.maxPriceManwon
      }),
    )
  })

  it('결과는 세 제약을 지키고 1만원 더 비싼 집은 어긴다', () => {
    fc.assert(
      fc.property(given, (base) => {
        const { maxPriceManwon } = calculateBudget(base, POLICY)
        return (
          isAffordable(maxPriceManwon, base, POLICY) &&
          !isAffordable(maxPriceManwon + 1, base, POLICY)
        )
      }),
    )
  })

  it('걸린 제약은 1만원 더 비싼 집을 실제로 막는 제약이다', () => {
    fc.assert(
      fc.property(given, (base) => {
        const result = calculateBudget(base, POLICY)
        const blocked = blockers(result.maxPriceManwon + 1, base, POLICY)
        const ltvName = base.firstHome ? 'first_home_ltv' : 'ltv'
        const expected = blocked.cap
          ? 'amount_cap'
          : blocked.ltv
            ? ltvName
            : 'dsr'
        return blocked.dsr || blocked.cap || blocked.ltv
          ? result.bindingConstraint === expected
          : false
      }),
    )
  })

  it('DSR에 걸리면서 대출을 받는 경우가 생성된다', () => {
    const samples = fc.sample(dsrCase, { numRuns: 50, seed: 1 })
    const hits = samples.filter((base) => {
      const result = calculateBudget(base, POLICY)
      return result.bindingConstraint === 'dsr' && result.loanManwon > 0
    })
    expect(hits.length).toBeGreaterThan(40)
  })

  it('대출은 0 이상이고 검토 가능한 금액에서 현금을 뺀 값이다', () => {
    fc.assert(
      fc.property(given, (base) => {
        const result = calculateBudget(base, POLICY)
        return (
          result.loanManwon >= 0 &&
          result.loanManwon === result.maxPriceManwon - base.cashManwon
        )
      }),
    )
  })
})

describe('calculateBudget 작은 설정에서 전부 세어 본 값과 비교', () => {
  // 1만원 더 비싼 집이 안 된다는 것만으로는 가장 큰 값인지 알 수 없음
  //   - 금액 한도가 위 구간에서 다시 커지는 설정이면 더 비싼 집이 가능
  //   - 가능한 집값을 0부터 전부 검사해 가장 큰 값을 찾음
  const SMALL_TIER_SETS: LoanPolicy['amountCapTiers'][] = [
    [{ priceUpToManwon: null, capManwon: 30 }],
    [
      { priceUpToManwon: 40, capManwon: 30 },
      { priceUpToManwon: 80, capManwon: 20 },
      { priceUpToManwon: null, capManwon: 10 },
    ],
    [
      { priceUpToManwon: 40, capManwon: 10 },
      { priceUpToManwon: 80, capManwon: 5 },
      { priceUpToManwon: null, capManwon: 60 },
    ],
  ]
  const smallPolicy = fc.record({
    generalLtvPercent: fc.constantFrom(1, 40, 50, 99, 100),
    firstHomeLtvPercent: fc.constantFrom(70, 100),
    amountCapTiers: fc.constantFrom(...SMALL_TIER_SETS),
    dsrLimitPercent: fc.constant(40),
    stressRatePercent: fc.constant(3),
    stressPeriodStart: fc.constant('2026-07-01'),
    stressPeriodEnd: fc.constant('2026-12-31'),
    mortgageRatePercent: fc.constant(5),
    termYears: fc.constant(30),
  })
  const smallInput = fc.record({
    cashManwon: fc.integer({ min: 0, max: 120 }),
    incomeManwon: fc.integer({ min: 0, max: 20 }),
    existingDebtManwon: fc.integer({ min: 0, max: 3 }),
    firstHome: fc.boolean(),
    asOf: fc.constant('2026-12-19'),
  })

  it('위 구간에서 살 수 있는 값이 구간의 시작과 같으면 그 구간은 못 산다', () => {
    const policy: LoanPolicy = {
      ...POLICY,
      generalLtvPercent: 50,
      amountCapTiers: [
        { priceUpToManwon: 40, capManwon: 10 },
        { priceUpToManwon: null, capManwon: 60 },
      ],
    }
    expect(calculateBudget(input({ cashManwon: 20 }), policy)).toMatchObject({
      maxPriceManwon: 30,
      bindingConstraint: 'amount_cap',
    })
  })

  it('가장 큰 가능한 집값과 같다', () => {
    fc.assert(
      fc.property(smallInput, smallPolicy, (given, policy) => {
        let expected = 0
        for (let price = 0; price <= given.cashManwon + 61; price += 1) {
          if (isAffordable(price, given, policy)) expected = price
        }
        return calculateBudget(given, policy).maxPriceManwon === expected
      }),
      { numRuns: 500 },
    )
  })
})

describe('실제 설정 파일', () => {
  it('설정에서 계산에 쓰는 값을 뽑아 계산한다', () => {
    const policy = loanPolicyFrom(config)
    expect(policy).toEqual({
      generalLtvPercent: config.regulation.loan.ltv.generalPercent,
      firstHomeLtvPercent: config.regulation.loan.ltv.firstHomePercent,
      amountCapTiers: config.regulation.loan.amountCap.tiers,
      dsrLimitPercent: config.regulation.loan.dsr.limitPercent,
      stressRatePercent: config.regulation.loan.stressRate.percent,
      stressPeriodStart: config.regulation.loan.stressRate.periodStart,
      stressPeriodEnd: config.regulation.loan.stressRate.periodEnd,
      mortgageRatePercent: config.market.mortgageRate.ratePercent,
      termYears: config.assumptions.termYears,
    })
    const given = input()
    const { maxPriceManwon } = calculateBudget(given, policy)
    expect(isAffordable(maxPriceManwon, given, policy)).toBe(true)
    expect(isAffordable(maxPriceManwon + 1, given, policy)).toBe(false)
  })
})
