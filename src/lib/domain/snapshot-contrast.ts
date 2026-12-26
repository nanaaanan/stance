import { describeVerdict, type Verdict } from './affordability'
import { formatManwon } from './budget-input'
import { kstInputFromIso, type VisitSnapshot } from './visit'

// 기록할 때의 값과 지금의 값을 나란히 놓는 표
//   - 두 쪽 모두 buildSnapshot이 만든 같은 모양
//     - 지금의 판정을 다른 함수로 계산하면 같은 가격과 예산에서도 판정이 달라질 수 있음

export type ContrastCell = { text: string } | { missing: string }

export type ContrastRow = {
  label: string
  then: ContrastCell
  now: ContrastCell
  changed: boolean
}

export type SnapshotContrast = {
  // 기록한 날의 한국 날짜
  capturedOn: string | null
  lead: string[]
  rows: ContrastRow[]
}

type Side = 'then' | 'now'

function hasRange(
  price: VisitSnapshot['price'],
): price is VisitSnapshot['price'] & {
  min_manwon: number
  max_manwon: number
} {
  return price.min_manwon !== null && price.max_manwon !== null
}

export function rangeCell(price: VisitSnapshot['price']): ContrastCell {
  if (hasRange(price)) {
    return price.min_manwon === price.max_manwon
      ? { text: formatManwon(price.min_manwon) }
      : {
          text: `${formatManwon(price.min_manwon)} - ${formatManwon(price.max_manwon)}`,
        }
  }
  // 0은 통계는 있으나 창 안에 유효 거래가 없는 것
  return price.valid_count === 0
    ? { missing: '최근 1년간 유효 거래가 없습니다.' }
    : { missing: '거래 통계가 없습니다.' }
}

function formatYm(ym: string | null): string | null {
  const parts = /^(\d{4})(0[1-9]|1[0-2])$/.exec(ym ?? '')
  return parts ? `${parts[1]}.${parts[2]}` : null
}

function countCell(price: VisitSnapshot['price']): ContrastCell {
  if (price.valid_count === null) return { missing: '거래 통계가 없습니다.' }
  const ym = formatYm(price.window_end_ym)
  return {
    text:
      ym === null
        ? `${price.valid_count}건`
        : `${price.valid_count}건 (${ym}까지 1년)`,
  }
}

function budgetCell(snapshot: VisitSnapshot, side: Side): ContrastCell {
  if (snapshot.budget !== null) {
    return { text: formatManwon(snapshot.budget.max_price_manwon) }
  }
  return {
    missing:
      side === 'then' ? '저장한 예산이 없었습니다.' : '저장한 예산이 없습니다.',
  }
}

export function verdictCell(snapshot: VisitSnapshot): ContrastCell {
  const { verdict } = snapshot
  if (verdict === null) {
    return {
      missing:
        snapshot.budget === null
          ? '예산이 없어 판정하지 않았습니다.'
          : '거래 통계가 없어 판정하지 않았습니다.',
    }
  }
  // 통계 줄이 없는 곳도 판정 함수는 거래 없음으로 답함
  //   - 거래가 없다고 확인된 것은 유효 거래가 0건일 때뿐
  if (verdict.kind === 'no_trade' && snapshot.price.valid_count === null) {
    return { missing: '거래 통계가 없어 판정하지 않았습니다.' }
  }
  const described = describeVerdict(verdict)
  if (described.badge === null) return { missing: described.message }
  if (verdict.kind !== 'over') return { text: described.badge }
  const gap = formatManwon(verdict.gapManwon)
  return {
    text: `${described.badge} (${gap}${verdict.gapIsLowerBound ? ' 이상' : ''})`,
  }
}

function sameVerdict(a: Verdict | null, b: Verdict | null): boolean {
  if (a === null || b === null) return a === b
  if (a.kind !== b.kind) return false
  if (a.kind !== 'over' || b.kind !== 'over') return true
  return a.gapManwon === b.gapManwon && a.gapIsLowerBound === b.gapIsLowerBound
}

// 달라진 까닭을 말하는 줄
//   - 예산이 달라졌으면 예산부터 말함
//     - 판정이 달라진 까닭이 사용자의 입력인지 시장인지 구분하게 함
//   - 가격이 달라졌다는 기준은 최저가와 최고가
//     - 거래건수와 기준 월은 매달 바뀌어 기준으로 쓰지 않음
function leadOf(then: VisitSnapshot, now: VisitSnapshot): string[] {
  const lead: string[] = []
  const thenBudget = then.budget?.max_price_manwon ?? null
  const nowBudget = now.budget?.max_price_manwon ?? null
  const budgetChanged = thenBudget !== nowBudget
  if (budgetChanged) {
    if (thenBudget === null) lead.push('기록할 때는 저장한 예산이 없었습니다.')
    else if (nowBudget === null) lead.push('지금은 저장한 예산이 없습니다.')
    else lead.push('기록할 때와 예산이 달라졌습니다.')
  }

  const thenRange = hasRange(then.price)
  const nowRange = hasRange(now.price)
  if (thenRange && nowRange) {
    const priceChanged =
      then.price.min_manwon !== now.price.min_manwon ||
      then.price.max_manwon !== now.price.max_manwon
    if (priceChanged) {
      lead.push(
        budgetChanged
          ? '실거래가 범위도 달라졌습니다.'
          : '기록한 뒤 실거래가 범위가 달라졌습니다.',
      )
    } else if (!budgetChanged && !sameVerdict(then.verdict, now.verdict)) {
      // 부대비용의 기준이나 면적 정보가 바뀌면 같은 가격과 예산에서도 판정이 달라짐
      lead.push(
        '실거래가 범위와 예산은 같지만 부대비용 계산이 달라져 판정이 달라졌습니다.',
      )
    } else if (!budgetChanged) {
      lead.push(
        thenBudget === null
          ? '기록할 때와 실거래가 범위가 같습니다.'
          : '기록할 때와 실거래가 범위, 예산이 같습니다.',
      )
    }
  } else if (thenRange) {
    lead.push('지금은 이 평형의 실거래가 범위가 없습니다.')
  } else if (nowRange) {
    lead.push('기록할 때는 실거래가 범위가 없었습니다.')
  } else if (
    !budgetChanged &&
    then.price.valid_count === now.price.valid_count
  ) {
    lead.push('기록할 때와 달라진 값이 없습니다.')
  }
  return lead
}

export function contrastSnapshot(
  then: VisitSnapshot,
  now: VisitSnapshot,
): SnapshotContrast {
  return {
    capturedOn:
      kstInputFromIso(then.captured_at)?.slice(0, 10).replaceAll('-', '.') ??
      null,
    lead: leadOf(then, now),
    rows: [
      {
        label: '실거래가 범위',
        then: rangeCell(then.price),
        now: rangeCell(now.price),
        changed:
          then.price.min_manwon !== now.price.min_manwon ||
          then.price.max_manwon !== now.price.max_manwon,
      },
      {
        label: '유효 거래',
        then: countCell(then.price),
        now: countCell(now.price),
        changed: then.price.valid_count !== now.price.valid_count,
      },
      {
        label: '검토 가능한 금액',
        then: budgetCell(then, 'then'),
        now: budgetCell(now, 'now'),
        changed:
          (then.budget?.max_price_manwon ?? null) !==
          (now.budget?.max_price_manwon ?? null),
      },
      {
        label: '예산 판정',
        then: verdictCell(then),
        now: verdictCell(now),
        changed: !sameVerdict(then.verdict, now.verdict),
      },
    ],
  }
}
