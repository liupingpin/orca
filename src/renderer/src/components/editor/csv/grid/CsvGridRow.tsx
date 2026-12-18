import { Fragment, type CSSProperties } from 'react'
import type { VirtualItem } from '@tanstack/react-virtual'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { CsvColumnResizeHandle } from './columns/CsvColumnResizeHandle'
import { CsvGridCell } from './CsvGridCell'
import { CSV_FROZEN_COLUMN_COUNT } from './csv-grid-frozen-layout'
import type { CsvGridInteraction } from './csv-grid-interaction'

/** One grid row: the header (index 0), a pinned leading data row, or a virtualized body row. */
export function CsvGridRow({
  row,
  index,
  columns,
  firstScrollable,
  gridId,
  frozen = false,
  style,
  interaction,
  focusGrid,
  onOpenUrl,
  onResize,
  onReset
}: {
  row: string[] | undefined
  /** 0 is the header; data row N is index N. */
  index: number
  columns: VirtualItem[]
  firstScrollable: number | undefined
  gridId: string
  frozen?: boolean
  style: CSSProperties
  interaction?: CsvGridInteraction
  focusGrid: () => void
  onOpenUrl?: (url: string, event: React.MouseEvent<HTMLAnchorElement>) => void
  onResize?: (column: number, width: number) => void
  onReset?: (column: number) => void
}): React.JSX.Element {
  const t = useTranslate()
  const header = index === 0
  return (
    <div
      role="row"
      aria-rowindex={index + 1}
      aria-busy={row === undefined}
      data-index={header ? undefined : index - 1}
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
        {header ? '#' : index}
      </div>
      {columns.map((column) => (
        <Fragment key={column.key}>
          {column.index === firstScrollable ? <div aria-hidden="true" /> : null}
          <CsvGridCell
            id={`${gridId}-${index}-${column.index}`}
            header={header}
            frozenRow={frozen && !header}
            value={row ? (row[column.index] ?? '') : t('csv.loadingCell', 'Loading…')}
            row={index}
            column={column.index}
            stickyLeft={column.index < CSV_FROZEN_COLUMN_COUNT ? column.start : undefined}
            interaction={interaction}
            focusGrid={focusGrid}
            onOpenUrl={header ? undefined : onOpenUrl}
          >
            {header && onResize && onReset ? (
              <CsvColumnResizeHandle
                index={column.index}
                width={column.size}
                onResize={onResize}
                onReset={onReset}
              />
            ) : null}
          </CsvGridCell>
        </Fragment>
      ))}
      <div aria-hidden="true" />
    </div>
  )
}
