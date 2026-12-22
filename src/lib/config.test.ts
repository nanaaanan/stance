import { describe, expect, it } from 'vitest'
import assumptionsJson from '../../config/assumptions.json'
import marketJson from '../../config/market.json'
import regulationJson from '../../config/regulation.json'
import districtsJson from '../../config/districts.json'
import journeyJson from '../../config/journey.json'
import {
  config,
  districts,
  journey,
  loadConfig,
  loadDistricts,
  loadJourney,
} from './config'

// 실제 파일을 복사해 한 곳만 바꾼 뒤 읽어 봄
function load(
  change: (raw: {
    regulation: typeof regulationJson
    market: typeof marketJson
    assumptions: typeof assumptionsJson
  }) => void,
) {
  const raw = structuredClone({
    regulation: regulationJson,
    market: marketJson,
    assumptions: assumptionsJson,
  })
  change(raw)
  return () => loadConfig(raw)
}

describe('커밋된 설정 파일', () => {
  it('검증을 통과함', () => {
    expect(config.regulation.loan.ltv.generalPercent).toBeGreaterThan(0)
    expect(load(() => {})).not.toThrow()
  })
})

describe('잘못 적힌 값', () => {
  it('100을 넘는 비율', () => {
    expect(
      load((raw) => {
        raw.regulation.loan.ltv.generalPercent = 400
      }),
    ).toThrow('loan.ltv.generalPercent')
  })

  it('LTV를 퍼센트가 아닌 소수로 적음', () => {
    expect(
      load((raw) => {
        raw.regulation.loan.ltv.firstHomePercent = 0.7
      }),
    ).toThrow('loan.ltv.firstHomePercent')
  })

  it('LTV에 소수점', () => {
    expect(
      load((raw) => {
        raw.regulation.loan.ltv.generalPercent = 40.5
      }),
    ).toThrow('loan.ltv.generalPercent')
  })

  it('생애최초 LTV가 일반 LTV보다 작음', () => {
    expect(
      load((raw) => {
        raw.regulation.loan.ltv.firstHomePercent = 30
      }),
    ).toThrow('우대')
  })

  it('세율을 소수 셋째 자리까지 적음', () => {
    expect(
      load((raw) => {
        raw.regulation.cost.ruralSpecialTax.ratePercent = 0.225
      }),
    ).toThrow('cost.ruralSpecialTax.ratePercent')
  })

  it.each([1, 11])('취득세율 반올림 자릿수가 %i', (digits) => {
    expect(
      load((raw) => {
        raw.regulation.cost.acquisitionTax.midFormula.roundDecimals = digits
      }),
    ).toThrow('roundDecimals')
  })

  it('취득세 산식의 숫자가 정수가 아님', () => {
    expect(
      load((raw) => {
        raw.regulation.cost.acquisitionTax.midFormula.priceMultiplier = 2.5
      }),
    ).toThrow('priceMultiplier')
  })

  it('음수 비율', () => {
    expect(
      load((raw) => {
        raw.regulation.loan.dsr.limitPercent = -40
      }),
    ).toThrow('loan.dsr.limitPercent')
  })

  it('만원 자리에 소수', () => {
    expect(
      load((raw) => {
        raw.regulation.loan.amountCap.tiers[0].capManwon = 6.5
      }),
    ).toThrow('loan.amountCap.tiers[0].capManwon')
  })

  it('금리 0', () => {
    expect(
      load((raw) => {
        raw.market.mortgageRate.ratePercent = 0
      }),
    ).toThrow('mortgageRate.ratePercent')
  })

  it('없는 달', () => {
    expect(
      load((raw) => {
        raw.market.mortgageRate.month = '2026-13'
      }),
    ).toThrow('mortgageRate.month')
  })

  it('없는 날짜', () => {
    expect(
      load((raw) => {
        raw.regulation.loan.maxTerm.effectiveDate = '2025-06-31'
      }),
    ).toThrow('loan.maxTerm.effectiveDate')
  })

  it('스트레스 금리 적용 기간의 앞뒤가 바뀜', () => {
    expect(
      load((raw) => {
        raw.regulation.loan.stressRate.periodStart = '2027-01-01'
      }),
    ).toThrow('적용 기간의 끝')
  })
})

describe('잘못 적힌 키', () => {
  it('오타 난 키는 무시하지 않고 걸림', () => {
    expect(
      load((raw) => {
        Object.assign(raw.regulation.loan.dsr, { limitPercnt: 40 })
      }),
    ).toThrow('limitPercnt')
  })

  it('빠진 키', () => {
    expect(
      load((raw) => {
        Reflect.deleteProperty(raw.assumptions, 'termYears')
      }),
    ).toThrow('termYears')
  })
})

describe('구간 표', () => {
  it('대출 한도 구간의 순서가 뒤바뀜', () => {
    expect(
      load((raw) => {
        raw.regulation.loan.amountCap.tiers[0].priceUpToManwon = 300000
      }),
    ).toThrow('오름차순')
  })

  it('마지막 구간이 열려 있지 않음', () => {
    expect(
      load((raw) => {
        raw.regulation.cost.brokerageCap.tiers.at(-1)!.priceUnderManwon = 200000
      }),
    ).toThrow('오름차순')
  })

  it('중간에 열린 구간이 있음', () => {
    expect(
      load((raw) => {
        raw.regulation.loan.amountCap.tiers[1].priceUpToManwon = null
      }),
    ).toThrow('오름차순')
  })

  it('취득세 구간의 끝이 뒤바뀜', () => {
    expect(
      load((raw) => {
        raw.regulation.cost.acquisitionTax.midUpToManwon = 50000
      }),
    ).toThrow('중간 구간의 끝')
  })

  it.each([
    ['minus', 30],
    ['priceDivisorManwon', 300],
    ['priceMultiplier', 3],
  ] as const)('취득세 산식의 %s를 잘못 옮김', (key, value) => {
    expect(
      load((raw) => {
        raw.regulation.cost.acquisitionTax.midFormula[key] = value
      }),
    ).toThrow('양 끝에서')
  })
})

describe('파일 사이의 규칙', () => {
  it('가정한 만기가 규제 만기를 넘음', () => {
    expect(
      load((raw) => {
        raw.assumptions.termYears = 40
      }),
    ).toThrow('규제 만기 30년')
  })

  it('규제 만기와 같으면 통과', () => {
    expect(
      load((raw) => {
        raw.assumptions.termYears = raw.regulation.loan.maxTerm.years
      }),
    ).not.toThrow()
  })
})

describe('여정 설정 파일', () => {
  function loadWith(change: (raw: typeof journeyJson) => void) {
    const raw = structuredClone(journeyJson)
    change(raw)
    return () => loadJourney(raw)
  }
  const contract = (raw: typeof journeyJson) =>
    raw.steps.find((step) => step.key === 'contract')!

  it('커밋된 파일은 검증을 통과함', () => {
    expect(journey.steps).toHaveLength(9)
    expect(loadWith(() => {})).not.toThrow()
  })

  it('key가 겹침', () => {
    expect(
      loadWith((raw) => {
        raw.steps[1].key = raw.steps[0].key
      }),
    ).toThrow('단계의 key가 겹침')
  })

  it('앱이 맡는 단계가 법정 단계 뒤에 끼어 있음', () => {
    expect(
      loadWith((raw) => {
        raw.steps.push({ ...raw.steps[0], key: 'review' })
      }),
    ).toThrow('앱이 맡는 단계는 앞쪽에 이어져 있어야 함')
  })

  it.each([
    [
      '앱이 맡는 단계의 key를 바꿈',
      (raw: typeof journeyJson) => {
        raw.steps[2].key = 'browse'
      },
    ],
    [
      '앱이 맡는 단계를 하나 지움',
      (raw: typeof journeyJson) => {
        raw.steps.shift()
      },
    ],
    [
      '앱이 맡는 단계의 순서를 바꿈',
      (raw: typeof journeyJson) => {
        ;[raw.steps[0], raw.steps[1]] = [raw.steps[1], raw.steps[0]]
      },
    ],
    [
      '앱이 맡는 단계를 하나 더함',
      (raw: typeof journeyJson) => {
        raw.steps.splice(4, 0, { ...raw.steps[0], key: 'review' })
      },
    ],
  ])('%s', (_name, change) => {
    expect(loadWith(change)).toThrow(
      '앱이 맡는 단계는 viewpoint, budget, search, visit 순서여야 함',
    )
  })

  it('기한만 있고 조문이 없음', () => {
    expect(
      loadWith((raw) => {
        contract(raw).legalBasis = null
      }),
    ).toThrow('모두 있거나 모두 없어야 함')
  })

  it('앱이 맡는 단계에 담당 직역을 적음', () => {
    expect(
      loadWith((raw) => {
        raw.steps[0].profession = '공인중개사'
      }),
    ).toThrow('의무와 담당 직역을 적을 수 없음')
  })

  it('기한이 0일', () => {
    expect(
      loadWith((raw) => {
        contract(raw).deadlineDays = 0
      }),
    ).toThrow('deadlineDays')
  })

  it('확인처가 법령정보센터가 아님', () => {
    expect(
      loadWith((raw) => {
        contract(raw).officialUrl = 'https://example.com/law'
      }),
    ).toThrow('officialUrl')
  })

  it('순서 규칙이 없는 단계를 가리킴', () => {
    expect(
      loadWith((raw) => {
        raw.orderRules[0].then = 'handover'
      }),
    ).toThrow('first가 앞이어야 함')
  })

  it('순서 규칙이 배열 순서와 반대', () => {
    expect(
      loadWith((raw) => {
        const rule = raw.orderRules[0]
        ;[rule.first, rule.then] = [rule.then, rule.first]
      }),
    ).toThrow('first가 앞이어야 함')
  })

  it('모르는 칸', () => {
    expect(
      loadWith((raw) => {
        Object.assign(raw.steps[0], { penalty: 500 })
      }),
    ).toThrow('journey.json')
  })
})

describe('구 목록 파일', () => {
  it('실제 파일이 검증을 통과하고 코드는 다섯 자리다', () => {
    expect(districts.length).toBe(districtsJson.districts.length)
    expect(districts[0]).toEqual({ code: '11110', name: '종로구' })
  })

  it.each([
    ['코드가 네 자리', [{ code: '1111', name: '종로구' }]],
    ['이름이 비어 있음', [{ code: '11110', name: '' }]],
    ['목록이 비어 있음', []],
    [
      '코드가 겹침',
      [
        { code: '11110', name: '종로구' },
        { code: '11110', name: '중구' },
      ],
    ],
  ])('%s이면 거절한다', (_, list) => {
    expect(() => loadDistricts({ districts: list })).toThrow(
      'config/districts.json 검증 실패',
    )
  })
})
