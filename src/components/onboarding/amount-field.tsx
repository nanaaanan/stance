import type { UseFormRegisterReturn } from 'react-hook-form'

type AmountFieldProps = {
  registration: UseFormRegisterReturn
  labelledBy: string
  // 같은 화면에 입력칸이 둘 이상이면 서로 다른 값을 넘길 것
  idPrefix: string
  hint: string
  errorMessage?: string
  readback: string
}

export function AmountField({
  registration,
  labelledBy,
  idPrefix,
  hint,
  errorMessage,
  readback,
}: AmountFieldProps) {
  const unitId = `${idPrefix}-unit`
  const hintId = `${idPrefix}-hint`
  const errorId = `${idPrefix}-error`
  const readbackId = `${idPrefix}-readback`

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-labelledby={labelledBy}
          // 단위도 설명에 연결
          //   - 화면을 보지 않는 사람에게 만원 단위가 전달되는 길은 여기뿐
          aria-describedby={`${unitId} ${hintId} ${errorMessage ? errorId : readbackId}`}
          aria-invalid={Boolean(errorMessage)}
          className="h-16 w-full rounded-2xl border border-input bg-background px-5 text-right text-2xl font-bold tabular-nums caret-primary outline-none transition-shadow focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 aria-invalid:border-destructive"
          {...registration}
        />
        <span id={unitId} className="shrink-0 text-lg font-semibold">
          만원
        </span>
      </div>
      <p id={hintId} className="text-sm text-muted-foreground">
        {hint}
      </p>
      {errorMessage ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      ) : (
        <p
          id={readbackId}
          aria-live="polite"
          className="min-h-6 text-base font-semibold"
        >
          {readback}
        </p>
      )}
    </div>
  )
}
