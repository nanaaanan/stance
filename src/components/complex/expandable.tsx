'use client'

import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

// 지표 한 줄. 왼쪽에 그림, 가운데에 값, 오른쪽에 펼침 화살표
//   - 값은 늘 보이고 계산 방법 같은 세부 설명은 화살표를 눌러야 열림
//   - 접힌 설명도 DOM에는 남겨 페이지 안 찾기와 읽기 프로그램이 닿게 함
export function Expandable({
  icon,
  label,
  head,
  more,
  children,
}: {
  // 그림은 요소로 받음. 서버 컴포넌트가 컴포넌트 함수를 넘기지 못함
  icon: ReactNode
  // 화살표 버튼의 이름에 쓰는 항목 이름
  label: string
  head: ReactNode
  // 없으면 화살표를 그리지 않음
  more?: ReactNode
  // 값 아래에 늘 보이는 내용
  children?: ReactNode
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <div className="flex items-start gap-3.5">
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground [&_svg]:size-5"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {head}
        {children}
        {more ? (
          <div
            id={id}
            hidden={!open}
            className="flex flex-col gap-1 text-xs text-muted-foreground tabular-nums"
          >
            {more}
          </div>
        ) : null}
      </div>
      {more ? (
        <button
          type="button"
          aria-label={`${label} 설명 ${open ? '접기' : '펼치기'}`}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
          className="pressable relative flex size-8 shrink-0 items-center justify-center rounded-full bg-grey-100 text-grey-700 after:absolute after:-inset-1.5 hover:bg-grey-200 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          <ChevronDown
            aria-hidden
            className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      ) : null}
    </div>
  )
}
