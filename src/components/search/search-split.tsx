'use client'

import { useState, type ReactNode } from 'react'

// 지도와 함께 보이는 검색 구성
//   - 폰: 필터 칩, 지도, 목록 순서로 위에서 아래로
//   - 태블릿과 PC: 왼쪽에 폰 폭의 목록, 나머지 전부가 지도. 목록은 접을 수 있음
export function SearchSplit({
  filter,
  panel,
  map,
}: {
  filter: ReactNode
  panel: ReactNode
  map: ReactNode
}) {
  const [folded, setFolded] = useState(false)
  return (
    // 3.5rem은 헤더 높이
    <div
      className={
        folded
          ? 'flex flex-col md:h-[calc(100dvh-3.5rem)]'
          : 'flex flex-col md:grid md:h-[calc(100dvh-3.5rem)] md:grid-cols-[26rem_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)] xl:grid-cols-[29rem_minmax(0,1fr)]'
      }
    >
      <div
        className={`sticky top-14 z-30 bg-surface px-5 py-2.5 md:px-8 md:static md:z-auto md:py-3 ${folded ? 'md:hidden' : ''}`}
      >
        {filter}
      </div>
      <div className="relative h-[42dvh] min-h-64 md:col-start-2 md:row-span-2 md:row-start-1 md:h-auto md:min-h-0 md:flex-1">
        {map}
        <button
          type="button"
          aria-expanded={!folded}
          aria-controls="search-panel"
          onClick={() => setFolded((value) => !value)}
          className="pressable absolute top-1/2 left-0 z-20 hidden h-14 w-7 -translate-y-1/2 items-center justify-center rounded-r-xl bg-card text-sub-foreground shadow-md hover:bg-grey-50 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none md:flex"
        >
          <span className="sr-only">
            {folded ? '목록 펼치기' : '목록 접기'}
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className={folded ? 'size-4' : 'size-4 rotate-180'}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 3 5 5-5 5" />
          </svg>
        </button>
      </div>
      <div
        id="search-panel"
        className={
          folded
            ? 'md:hidden'
            : 'md:col-start-1 md:row-start-2 md:overflow-y-auto md:overscroll-contain'
        }
      >
        {panel}
      </div>
    </div>
  )
}
