'use client'

import { cn } from 'cn'
import Link from 'next/link'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

// 버튼이나 링크 옆의 물음표. 누르면 그 버튼의 결과를 알리는 짧은 안내가 뜸
//   - 마우스를 올릴 때만 뜨는 방식은 손가락으로 쓰는 기기에서 볼 방법이 없음
//   - 안내는 감싼 줄 전체의 가운데 아래에 뜸
//     - 물음표 기준으로 띄우면 좁은 화면에서 오른쪽으로 넘침
export function HelpTip({
  label,
  note,
  children,
  className,
  outside = false,
  inside = false,
  anchor = 'self',
  phoneUp = false,
  wideEnd = false,
}: {
  // 물음표 버튼의 이름. 예: "건너뛰기 안내"
  label: string
  // 안내 안의 링크는 HelpTipLink로
  note: ReactNode
  children: ReactNode
  className?: string
  // 물음표를 줄 밖 오른쪽에 띄움. 감싼 버튼의 폭이 옆 버튼과 같아야 할 때
  outside?: boolean
  // 물음표를 감싼 버튼 안 오른쪽에 겹쳐 둠. 버튼은 오른쪽 안쪽 여백(pr-9)을 비워 둘 것
  inside?: boolean
  // 안내가 뜨는 기준. parent면 position이 걸린 가장 가까운 조상의 가운데 아래
  //   - 좁은 칸 안의 물음표는 칸 기준으로 띄우면 화면 밖으로 넘침
  anchor?: 'self' | 'parent'
  // 폰에서 화면 아래에 붙은 줄 안에 있으면 안내를 위로 띄움
  phoneUp?: boolean
  // 태블릿 이상에서 안내의 오른쪽 끝을 감싼 줄에 맞춤. 화면 오른쪽 끝에 놓인 버튼용
  wideEnd?: boolean
}) {
  const id = useId()
  const wrap = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const button = (
    <button
      type="button"
      aria-label={label}
      aria-expanded={open}
      aria-controls={id}
      onClick={() => setOpen((value) => !value)}
      className={cn(
        outside && 'absolute top-1/2 left-full ml-2 -translate-y-1/2',
        inside && 'absolute top-1/2 right-2.5 -translate-y-1/2',
        'pressable inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-bold after:absolute after:-inset-3 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
        inside
          ? 'bg-white text-teal-700 hover:bg-grey-50'
          : 'bg-grey-200 text-grey-700 hover:bg-grey-300',
        !outside && !inside && 'relative',
      )}
    >
      ?
    </button>
  )

  return (
    <span
      ref={wrap}
      className={cn(
        'inline-flex items-center gap-2',
        anchor === 'self' && 'relative',
        className,
      )}
    >
      {inside ? (
        <span className="relative inline-flex min-w-0 flex-1">
          {children}
          {button}
        </span>
      ) : (
        <>
          {children}
          {button}
        </>
      )}
      {/* 읽기 프로그램이 뜬 안내를 읽도록 자리는 항상 둠 */}
      <span id={id} role="status" className="contents">
        {open ? (
          <span
            className={cn(
              'absolute top-[calc(100%+0.5rem)] left-1/2 z-50 w-max max-w-[min(20rem,calc(100vw-2.5rem))] -translate-x-1/2 rounded-xl bg-grey-900 px-3.5 py-2 text-center text-[0.8125rem] leading-normal font-normal break-keep text-balance text-white',
              phoneUp && 'max-md:top-auto max-md:bottom-[calc(100%+0.5rem)]',
              wideEnd && 'md:right-0 md:left-auto md:translate-x-0',
            )}
          >
            {note}
          </span>
        ) : null}
      </span>
    </span>
  )
}

// 어두운 안내 안의 링크. 밑줄과 밝은 터쿼이즈로 누를 수 있음을 알림
export function HelpTipLink({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) {
  return (
    <Link
      href={href}
      className="font-semibold text-teal-100 underline underline-offset-4"
    >
      {children}
    </Link>
  )
}
