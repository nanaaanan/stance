'use client'

import { useEffect, useState } from 'react'
import { config, districts } from '@/lib/config'
import { priceCeilings } from '@/lib/domain/affordability'
import {
  countReachableDistricts,
  coversDistricts,
  districtFloorsSchema,
  type DistrictFloor,
} from '@/lib/domain/search-list'

const { cost } = config.regulation
const SGG_CDS = districts.map((district) => district.code)

// 입력한 현금만으로 볼 수 있는 구의 수
//   - 구마다의 최저가를 받아 브라우저에서 비교
//     - 입력 중인 금액을 서버로 보내지 않음
//   - 덧붙이는 정보라 받지 못하면 아무것도 보이지 않음
export function CashReach({ cashManwon }: { cashManwon: number | null }) {
  const [floors, setFloors] = useState<DistrictFloor[] | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/district-floors', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: unknown) => {
        const parsed = districtFloorsSchema.safeParse(body)
        if (parsed.success && coversDistricts(parsed.data.floors, SGG_CDS)) {
          setFloors(parsed.data.floors)
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  const ready = floors !== null && cashManwon !== null && cashManwon > 0
  return (
    <div
      aria-live="polite"
      className={
        ready
          ? 'flex min-h-21 flex-col justify-center gap-0.5 rounded-2xl bg-muted px-5 py-4 text-sm'
          : 'min-h-21'
      }
    >
      {ready ? (
        <>
          <p className="font-semibold tabular-nums">
            대출 없이 검토 가능한 구: 서울 {floors.length}개 중{' '}
            {countReachableDistricts(floors, priceCeilings(cashManwon, cost))}개
          </p>
          <p className="text-xs text-muted-foreground">
            최근 1년 실거래가에 법정 부대비용을 더한 금액으로 셌습니다.
          </p>
        </>
      ) : null}
    </div>
  )
}
