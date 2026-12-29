import { Fragment, memo } from 'react'
import type { VirtualItem } from '@tanstack/react-virtual'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { csvRainbowTextClass } from '@/lib/monaco-languages/csv-rainbow-palette'
import { editorShortcutMatches } from '../../commands/editor-shortcuts'
import { CsvColumnResizeHandle } from './columns/CsvColumnResizeHandle'
import { CsvCellValue } from './CsvCellValue'
import { csvCellIsSelected, type CsvCellSelection } from './csv-cell-selection'
import { CSV_FROZEN_COLUMN_COUNT } from './csv-grid-frozen-layout'
import type { CsvGridInteraction } from './csv-grid-interaction'

function focusCellInput(node: HTMLTextAreaElement | null): void {
  node?.focus({ preventScroll: true })
}

type CellInteraction = {
  setColumnWidth?: (index: number, width?: number) => void
  onEdit?: CsvGridInteraction['edit']
  editor?: CsvGridInteraction
  onOpenUrl?: (url: string, event: React.MouseEvent<HTMLAnchorElement>) => void
  focusGrid: () => void
}

export const CsvGridRowCells = memo(function CsvGridRowCells({
  gridId,
  row,
  values,
  columns,
  firstScrollable,
  frozen = false,
  selection,
  editor,
  onEdit,
  onOpenUrl,
  setColumnWidth,
  focusGrid
}: CellInteraction & {
  gridId: string
  row: number
  values: readonly string[] | undefined
  columns: readonly VirtualItem[]
  /** The column the spacer for skipped columns goes before; the pinned ones always render first. */
  firstScrollable: number | undefined
  /** The header or a leading data row pinned under it. */
  frozen?: boolean
  selection: CsvCellSelection | null
}) {
  const t = useTranslate()
  const loading = values ? '' : t('csv.loadingCell', 'Loading…')
  return columns.map(({ index, key, size, start }) => (
    <Fragment key={key}>
      {index === firstScrollable ? <div aria-hidden="true" /> : null}
      <CsvGridCell
        row={row}
        column={index}
        id={`${gridId}-${row}-${index}`}
        value={values?.[index] ?? loading}
        headerWidth={row === 0 ? size : undefined}
        setColumnWidth={setColumnWidth}
        stickyLeft={index < CSV_FROZEN_COLUMN_COUNT ? start : undefined}
        frozenRow={frozen && row !== 0}
        selected={onEdit ? csvCellIsSelected(selection, row, index) : undefined}
        focused={selection?.focus.row === row && selection.focus.column === index}
        editor={editor?.editing?.position.column === index ? editor : undefined}
        onEdit={onEdit}
        onOpenUrl={onOpenUrl}
        focusGrid={focusGrid}
      />
    </Fragment>
  ))
})

const CsvGridCell = memo(function CsvGridCell({
  value,
  row,
  column,
  id,
  headerWidth,
  setColumnWidth,
  stickyLeft,
  frozenRow = false,
  selected,
  focused,
  onEdit,
  editor,
  onOpenUrl,
  focusGrid
}: CellInteraction & {
  value: string
  row: number
  column: number
  id: string
  headerWidth?: number
  /** Sticky `left` offset for a frozen column; undefined for scrolling columns. */
  stickyLeft?: number
  /** A leading data row pinned under the header; it shares the header's opaque background. */
  frozenRow?: boolean
  selected?: boolean
  focused: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const header = headerWidth !== undefined
  return (
    <div
      id={id}
      role={header ? 'columnheader' : onEdit ? 'gridcell' : 'cell'}
      aria-colindex={column + 2}
      aria-label={header ? value : undefined}
      aria-selected={selected}
      data-active={focused}
      data-csv-row={row}
      data-csv-column={column}
      style={stickyLeft === undefined ? undefined : { position: 'sticky', left: stickyLeft }}
      className={cn(
        header
          ? 'relative flex min-w-0 items-center border-b border-r border-border/60 font-medium aria-selected:bg-accent data-[active=true]:ring-1 data-[active=true]:ring-inset data-[active=true]:ring-ring'
          : 'flex min-w-0 items-center overflow-hidden border-b border-r border-border/40 aria-selected:bg-accent data-[active=true]:ring-1 data-[active=true]:ring-inset data-[active=true]:ring-ring',
        csvRainbowTextClass(column),
        // Opaque so scrolled columns do not show through the pinned ones.
        stickyLeft !== undefined &&
          (header || frozenRow ? 'z-20 bg-muted' : 'z-10 bg-background group-hover:bg-accent')
      )}
      title={value}
      onDoubleClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a,[role="separator"]')) {
          return
        }
        onEdit?.(row, column)
      }}
    >
      {editor?.editing ? (
        <Textarea
          ref={focusCellInput}
          variant="cell"
          rows={1}
          aria-label={t('csv.editCell', 'Edit row {{row}}, column {{column}}', {
            row: row + 1,
            column: column + 1
          })}
          value={editor.editing.value}
          onChange={(event) => editor.change(event.target.value)}
          onBlur={() => editor.commit()}
          onKeyDown={(event) => {
            event.stopPropagation()
            if (event.nativeEvent.isComposing) {
              return
            }
            if (editorShortcutMatches('editor.save', event)) {
              event.preventDefault()
              if (!event.repeat) {
                editor.save()
              }
            } else if (event.key === 'Escape') {
              event.preventDefault()
              editor.cancel()
              focusGrid()
            } else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
              event.preventDefault()
              if (editor.commit()) {
                focusGrid()
              }
            }
          }}
        />
      ) : (
        <div className="flex min-w-0 flex-1 items-center px-2">
          {header ? (
            <span className="truncate">{value}</span>
          ) : (
            <CsvCellValue value={value} onOpenUrl={onOpenUrl} />
          )}
        </div>
      )}
      {header && setColumnWidth ? (
        <CsvColumnResizeHandle
          index={column}
          width={headerWidth}
          onResize={setColumnWidth}
          onReset={setColumnWidth}
        />
      ) : null}
    </div>
  )
})
