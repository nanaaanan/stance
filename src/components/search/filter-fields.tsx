'use client'

import { useId } from 'react'
import type { District } from '@/lib/config'
import { AREA_BANDS, type SearchFilters } from '@/lib/domain/search-query'
import { SelectBox } from '@/components/ui/select-box'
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
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-sgg`} className="text-sm font-semibold">
          지역
        </label>
        <SelectBox
          wrapClassName="flex"
          id={`${id}-sgg`}
          value={value.sggCd ?? ALL}
          onChange={(event) =>
            onChange({
              ...value,
              sggCd: event.target.value === ALL ? null : event.target.value,
            })
          }
          className="h-14 rounded-2xl border border-input bg-background pl-4 text-base outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25"
        >
          <option value={ALL}>서울 전체</option>
          {districts.map((district) => (
            <option key={district.code} value={district.code}>
              {district.name}
            </option>
          ))}
        </SelectBox>
      </div>

      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 text-sm font-semibold">면적</legend>
        {[null, ...AREA_BANDS].map((band) => (
          <label
            key={band ?? ALL}
            className="pressable flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-1 text-sm has-checked:bg-primary-soft has-checked:font-semibold"
          >
            <input
              type="radio"
              name={`${id}-area`}
              checked={value.areaBand === band}
              onChange={() => onChange({ ...value, areaBand: band })}
              className="choice-radio size-5 shrink-0"
            />
            {band === null ? '전체' : BAND_NAMES[band]}
          </label>
        ))}
      </fieldset>
    </div>
  )
}
