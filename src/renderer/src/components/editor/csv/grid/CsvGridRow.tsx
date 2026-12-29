import type { ComponentProps, CSSProperties } from 'react'
import { cn } from '@/lib/class-names'
import { CsvGridRowCells } from './CsvGridCell'

/** One grid row: the header (row 0), a pinned leading data row, or a virtualized body row. */
export function CsvGridRow({
  style,
  ...cells
}: ComponentProps<typeof CsvGridRowCells> & { style: CSSProperties }): React.JSX.Element {
  const { row, values, frozen = false } = cells
  const header = row === 0
  return (
    <div
      role="row"
      aria-rowindex={row + 1}
      aria-busy={values === undefined}
      data-index={header ? undefined : row - 1}
      className={frozen ? 'grid' : 'group absolute left-0 top-0 grid hover:bg-accent/40'}
      style={style}
    >
      <div
        role={header ? 'columnheader' : 'rowheader'}
        aria-colindex={1}
        className={cn(
          'sticky left-0 flex items-center justify-end border-b border-r px-2 text-muted-foreground',
          frozen
            ? 'z-20 border-border/60 bg-muted font-normal'
            : 'z-10 border-border/40 bg-background group-hover:bg-accent'
        )}
      >
        {header ? '#' : row}
      </div>
      <CsvGridRowCells {...cells} />
      <div aria-hidden="true" />
    </div>
  )
}
