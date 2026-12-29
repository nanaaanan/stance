'use client'

import { useEffect, useState, type ReactNode } from 'react'

// 화면 아래에 잠깐 뜨는 알림
//   - 놓쳐도 되는 안내에만 씀. 같은 내용이 화면 어딘가에 따로 있어야 함
//   - 닫는 버튼을 함께 둠. 시간만으로 사라지면 읽는 속도가 느린 사람이 놓침
const SHOW_MS = 7000

export function Snackbar({
  children,
  onClose,
}: {
  children: ReactNode
  onClose?: () => void
}) {
  const [open, setOpen] = useState(true)

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => setOpen(false), SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open) onClose?.()
  }, [open, onClose])

  return (
    // 폰에서는 아래 탭 줄 위에 뜸
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tab-bar-h)+1rem)] z-50 flex justify-center px-4 md:bottom-8"
    >
      {open ? (
        <div className="rise pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-grey-900 py-2 pr-2 pl-4 text-sm text-white shadow-lg">
          <p className="break-keep">{children}</p>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="pressable inline-flex h-9 shrink-0 items-center rounded-xl px-3 font-semibold text-teal-100 hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-white/50 focus-visible:outline-none"
          >
            닫기
          </button>
        </div>
      ) : null}
    </div>
  )
}
