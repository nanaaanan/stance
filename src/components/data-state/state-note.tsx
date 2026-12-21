import { describeDataState, type DataState } from '@/lib/domain/data-state'

export function StateNote({ state }: { state: DataState }) {
  return (
    <p className="text-sm text-muted-foreground">
      {describeDataState(state).message}
    </p>
  )
}
