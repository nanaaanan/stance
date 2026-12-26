import { MissingValue } from '@/components/data-state/missing-value'
import type {
  ContrastCell,
  SnapshotContrast,
} from '@/lib/domain/snapshot-contrast'

function Cell({ cell }: { cell: ContrastCell }) {
  return 'text' in cell ? cell.text : <MissingValue reason={cell.missing} />
}

export function SnapshotContrastTable({
  contrast,
}: {
  contrast: SnapshotContrast
}) {
  return (
    <section aria-labelledby="visit-contrast" className="flex flex-col gap-3">
      <h2 id="visit-contrast" className="text-lg font-semibold">
        기록할 때와 지금
      </h2>
      {contrast.lead.map((line) => (
        <p key={line} className="text-sm">
          {line}
        </p>
      ))}
      <table className="w-full table-fixed border-collapse text-sm break-keep">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="w-1/4 py-2 pr-2 font-medium">
              <span className="sr-only">항목</span>
            </th>
            <th scope="col" className="py-2 pr-2 font-medium">
              기록할 때
              {contrast.capturedOn !== null ? (
                <span className="block text-xs font-normal text-muted-foreground">
                  {contrast.capturedOn}
                </span>
              ) : null}
            </th>
            <th scope="col" className="py-2 font-medium">
              지금
            </th>
          </tr>
        </thead>
        <tbody>
          {contrast.rows.map((row) => (
            <tr key={row.label} className="border-b align-top">
              <th scope="row" className="py-2 pr-2 text-left font-medium">
                {row.label}
              </th>
              <td className="py-2 pr-2">
                <Cell cell={row.then} />
              </td>
              <td className={row.changed ? 'py-2 font-semibold' : 'py-2'}>
                <Cell cell={row.now} />
                {row.changed ? (
                  <span className="block text-xs font-normal text-muted-foreground">
                    달라짐
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
