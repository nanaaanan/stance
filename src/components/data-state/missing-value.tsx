// reason에 기본값을 두지 말 것
//   - 값이 없는 이유를 쓰는 곳마다 밝히게 하는 장치
//   - 빈칸, 0, 줄표로 대신하면 없는 값과 0인 값이 구분되지 않음
export function MissingValue({ reason }: { reason: string }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-muted-foreground">정보 미확인</span>
      <span className="text-xs text-muted-foreground">{reason}</span>
    </span>
  )
}
