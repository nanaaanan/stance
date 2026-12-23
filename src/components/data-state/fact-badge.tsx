// 판정이 아닌 사실 표시
//   - 판정 배지와 모양이 같으면 사실이 판정으로 읽힘
export function FactBadge({ children }: { children: string }) {
  return (
    <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs">
      {children}
    </span>
  )
}
