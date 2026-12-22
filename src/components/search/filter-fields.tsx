'use client'

import { useId } from 'react'
import type { District } from '@/lib/config'
import { AREA_BANDS, type SearchFilters } from '@/lib/domain/search-query'
import { BAND_NAMES } from './band-names'

const ALL = ''

// 값을 갖지 않는 입력 묶음
//   - PC 패널과 모바일 시트가 같은 입력을 쓰고 값을 반영하는 때만 다름
export function FilterFields({
  districts,
  value,
  onChange,
}: {
  districts: District[]
  value: SearchFilters
  onChange: (next: SearchFilters) => void
}) {
  // 한 화면에 두 벌이 함께 그려져 id가 겹치지 않아야 함
  const id = useId()

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-sgg`} className="text-sm font-semibold">
          구
        </label>
        <select
          id={`${id}-sgg`}
          value={value.sggCd ?? ALL}
          onChange={(event) =>
            onChange({
              ...value,
              sggCd: event.target.value === ALL ? null : event.target.value,
            })
          }
          className="h-10 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value={ALL}>서울 전체</option>
          {districts.map((district) => (
            <option key={district.code} value={district.code}>
              {district.name}
            </option>
          ))}
        </select>
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">면적</legend>
        {[null, ...AREA_BANDS].map((band) => (
          <label
            key={band ?? ALL}
            className="flex min-h-9 items-center gap-2 text-sm"
          >
            <input
              type="radio"
              name={`${id}-area`}
              checked={value.areaBand === band}
              onChange={() => onChange({ ...value, areaBand: band })}
              className="size-4 accent-foreground"
            />
            {band === null ? '전체' : BAND_NAMES[band]}
          </label>
        ))}
      </fieldset>
    </div>
  )
}
