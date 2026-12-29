import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useLatestHandler } from '@/lib/use-latest-handler'
import { csvSelectionBounds } from './csv-cell-selection'
import { CsvGridRow } from './CsvGridRow'
import { CSV_FROZEN_ROW_COUNT } from '../document/csv-delimiter-detection'
import {
  CSV_FROZEN_COLUMN_COUNT,
  csvFrozenGridLayout,
  csvPinnedColumnRange
} from './csv-grid-frozen-layout'
import { useCsvGridScroll, useCsvGridScrollRestoration } from './useCsvGridScroll'
import type { CsvGridInteraction } from './csv-grid-interaction'
import type { CsvColumnWidths } from './columns/csv-column-width-preferences'

const ROW_HEIGHT = 28
// Keep the scroll surface below Chromium's layout extent limit.
const SCROLL_WINDOW_ROWS = 500_000

export function CsvGrid({
  header,
  rowCount,
  columnCount,
  sampleRows,
  getRow,
  onVisibleRows,
  onOpenUrl,
  interaction,
  columnWidths,
  scrollCacheKey,
  onColumnWidthsChange
}: {
  header: string[]
  rowCount: number
  columnCount: number
  sampleRows: string[][]
  getRow: (index: number) => string[] | undefined
  onVisibleRows?: (first: number, last: number) => void
  onOpenUrl?: (url: string, event: React.MouseEvent<HTMLAnchorElement>) => void
  interaction?: CsvGridInteraction
  columnWidths?: CsvColumnWidths
  /** Remembers scroll position across remounts; scope it per pane so splits restore independently. */
  scrollCacheKey?: string
  onColumnWidthsChange?: (widths: CsvColumnWidths) => void
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const scrollRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const gridId = useId()
  const dragging = useRef(false)
  const scrolledFocusVersion = useRef(-1)
  const focusGrid = useCallback(() => gridRef.current?.focus({ preventScroll: true }), [])
  const { windowStart, setWindowStart, windowScrollKey, savedScroll } = useCsvGridScroll(
    scrollCacheKey ?? gridId,
    Math.floor(Math.max(0, rowCount - 1) / SCROLL_WINDOW_ROWS) * SCROLL_WINDOW_ROWS
  )
  const [localWidths, setLocalWidths] = useState<CsvColumnWidths>({})
  // Data rows pinned under the header; the virtualized body starts after them.
  const frozenRowCount = Math.min(CSV_FROZEN_ROW_COUNT - 1, rowCount)
  const frozenHeight = (frozenRowCount + 1) * ROW_HEIGHT
  const bodyStart = Math.max(windowStart, frozenRowCount)
  const widthOverrides = columnWidths ?? localWidths
  const rowNumberWidth = Math.max(48, String(rowCount).length * 8 + 16)
  const widths = useMemo(() => {
    const result = Array.from({ length: columnCount }, () => 80)
    for (const row of [header, ...sampleRows.slice(0, 200)]) {
      row.forEach((cell, index) => {
        if (index < columnCount) {
          result[index] = Math.max(result[index]!, Math.min(320, cell.length * 7 + 24))
        }
      })
    }
    return result
  }, [header, sampleRows, columnCount])
  const rows = useVirtualizer({
    count: Math.max(0, Math.min(windowStart + SCROLL_WINDOW_ROWS, rowCount) - bodyStart),
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
    paddingStart: frozenHeight,
    scrollPaddingStart: frozenHeight,
    useFlushSync: false,
    // Lay out the first frame at the restored offset instead of painting row 0 and jumping.
    initialOffset: () => savedScroll?.top ?? 0
  })
  const columns = useVirtualizer({
    horizontal: true,
    count: columnCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => widthOverrides[index] ?? widths[index] ?? 80,
    paddingStart: rowNumberWidth,
    overscan: 2,
    useFlushSync: false,
    rangeExtractor: csvPinnedColumnRange,
    // scrollToIndex must land scrolled columns right of the pinned ones, not under them.
    scrollPaddingStart:
      rowNumberWidth +
      widths
        .slice(0, CSV_FROZEN_COLUMN_COUNT)
        .reduce((sum, width, index) => sum + (widthOverrides[index] ?? width), 0),
    initialOffset: () => savedScroll?.left ?? 0
  })
  useCsvGridScrollRestoration(scrollRef, windowScrollKey)
  const appliedColumnWidthsRef = useRef<CsvColumnWidths | undefined>(columnWidths)
  useLayoutEffect(() => columns.measure(), [columns, widths])
  useLayoutEffect(() => {
    const previous = appliedColumnWidthsRef.current
    appliedColumnWidthsRef.current = columnWidths
    if (previous === columnWidths) {
      return
    }
    const keys = new Set([...Object.keys(previous ?? {}), ...Object.keys(columnWidths ?? {})])
    for (const key of keys) {
      const index = Number(key)
      if (!Number.isInteger(index) || index < 0 || index >= columnCount) {
        continue
      }
      if (previous?.[index] === columnWidths?.[index]) {
        continue
      }
      const nextWidth = columnWidths?.[index] ?? widths[index] ?? 80
      if (columns.itemSizeCache.get(index) !== nextWidth) {
        columns.resizeItem(index, nextWidth)
      }
    }
  }, [columnCount, columnWidths, columns, widths])
  const virtualRows = rows.getVirtualItems()
  const virtualColumns = columns.getVirtualItems()
  const first = virtualRows[0]?.index
  const last = virtualRows.at(-1)?.index
  useEffect(() => {
    if (first !== undefined && last !== undefined) {
      onVisibleRows?.(first + bodyStart, last + bodyStart)
    }
  }, [first, last, bodyStart, onVisibleRows])
  const setColumnWidth = useLatestHandler((index: number, width?: number) => {
    const next = { ...widthOverrides }
    if (width === undefined) {
      delete next[index]
    } else {
      next[index] = width
    }
    if (onColumnWidthsChange) {
      onColumnWidthsChange(next)
    } else {
      setLocalWidths(next)
    }
    columns.resizeItem(index, width ?? widths[index] ?? 80)
  })
  const edit = useLatestHandler((row: number, column: number) => interaction?.edit(row, column))
  const openUrl = useLatestHandler((url: string, event: React.MouseEvent<HTMLAnchorElement>) =>
    onOpenUrl?.(url, event)
  )
  const selection = interaction?.selection ?? null
  const active = selection?.focus
  const revealFocus = interaction?.revealFocus === true
  const bounds = selection && csvSelectionBounds(selection)
  useLayoutEffect(() => {
    if (!active || scrolledFocusVersion.current === interaction?.focusVersion) {
      return
    }
    if (interaction?.editing) {
      scrolledFocusVersion.current = interaction.focusVersion
      return
    }
    const targetWindow =
      active.row <= frozenRowCount
        ? windowStart
        : Math.floor(Math.max(0, active.row - 1) / SCROLL_WINDOW_ROWS) * SCROLL_WINDOW_ROWS
    if (targetWindow !== windowStart) {
      setWindowStart(targetWindow)
      return
    }
    if (active.row > frozenRowCount) {
      rows.scrollToIndex(active.row - 1 - bodyStart, { align: revealFocus ? 'center' : 'auto' })
    }
    if (active.column >= CSV_FROZEN_COLUMN_COUNT) {
      columns.scrollToIndex(active.column, { align: 'auto' })
    }
    if (revealFocus) {
      gridRef.current?.focus({ preventScroll: true })
    }
    scrolledFocusVersion.current = interaction?.focusVersion ?? -1
  }, [
    active,
    revealFocus,
    interaction?.editing,
    interaction?.focusVersion,
    rows,
    columns,
    windowStart,
    setWindowStart,
    bodyStart,
    frozenRowCount
  ])
  useEffect(() => {
    const finish = (): void => {
      dragging.current = false
    }
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('blur', finish)
    return () => {
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('blur', finish)
    }
  }, [])
  const pointerCell = (event: React.PointerEvent): { row: number; column: number } | null => {
    if (
      !(event.target instanceof Element) ||
      event.target.closest('a,textarea,[role="separator"]')
    ) {
      return null
    }
    const cell = event.target.closest('[data-csv-row]')
    if (!cell) {
      return null
    }
    const row = Number(cell.getAttribute('data-csv-row'))
    const column = Number(cell.getAttribute('data-csv-column'))
    return Number.isInteger(row) && Number.isInteger(column) ? { row, column } : null
  }
  const activeMounted =
    active &&
    virtualColumns.some((column) => column.index === active.column) &&
    (active.row <= frozenRowCount ||
      virtualRows.some((row) => row.index + bodyStart + 1 === active.row))

  const totalWidth = columns.getTotalSize()
  const { template: gridTemplate, firstScrollable } = csvFrozenGridLayout(
    virtualColumns,
    rowNumberWidth,
    totalWidth
  )
  // Unselected, unedited rows get stable props, so selecting or typing redraws only the rows it touches.
  const rowProps = (row: number) => ({
    row,
    gridId,
    columns: virtualColumns,
    firstScrollable,
    selection: bounds && row >= bounds.firstRow && row <= bounds.lastRow ? selection : null,
    editor: interaction?.editing?.position.row === row ? interaction : undefined,
    onEdit: interaction ? edit : undefined,
    onOpenUrl: row > 0 && onOpenUrl ? openUrl : undefined,
    setColumnWidth: row === 0 ? setColumnWidth : undefined,
    focusGrid
  })
  const moveWindow = (start: number): void => {
    setWindowStart(start)
    scrollRef.current?.scrollTo({ top: 0 })
  }
  return (
    <>
      <div
        ref={scrollRef}
        data-testid="csv-scroll"
        className="relative min-h-0 flex-1 overflow-auto scrollbar-editor font-mono text-xs"
        onScroll={(event) => {
          if (!interaction?.editing) {
            return
          }
          const position = interaction.editing.position
          const cell = gridRef.current
            ?.querySelector(
              `[data-csv-row="${position.row}"][data-csv-column="${position.column}"]`
            )
            ?.getBoundingClientRect()
          const viewport = event.currentTarget.getBoundingClientRect()
          // Caret visibility can scroll a clipped input while the user is still typing.
          if (
            cell &&
            cell.bottom > viewport.top + (position.row > frozenRowCount ? frozenHeight : 0) &&
            cell.top < viewport.bottom &&
            cell.right > viewport.left &&
            cell.left < viewport.right
          ) {
            return
          }
          if (!interaction.commit()) {
            if (position.row > frozenRowCount) {
              rows.scrollToIndex(position.row - 1 - bodyStart, { align: 'auto' })
            }
            columns.scrollToIndex(position.column, { align: 'auto' })
          }
        }}
      >
        <div
          ref={gridRef}
          role={interaction ? 'grid' : 'table'}
          data-testid="csv-grid"
          data-csv-owner={interaction?.ownerId}
          tabIndex={interaction ? 0 : undefined}
          aria-label={interaction ? t('csv.editor', 'CSV editor') : undefined}
          aria-activedescendant={
            activeMounted ? `${gridId}-${active.row}-${active.column}` : undefined
          }
          onKeyDown={interaction?.keyDown}
          onCopy={interaction?.copy}
          onPaste={interaction?.paste}
          onPointerDown={(event) => {
            const cell = pointerCell(event)
            if (!interaction || !cell || event.button !== 0) {
              return
            }
            event.preventDefault()
            if (interaction.select(cell.row, cell.column, event.shiftKey)) {
              dragging.current = true
              focusGrid()
            }
          }}
          onPointerMove={(event) => {
            const cell = pointerCell(event)
            if (interaction && dragging.current && cell) {
              interaction.select(cell.row, cell.column, true)
            }
          }}
          aria-rowcount={rowCount + 1}
          aria-colcount={columnCount + 1}
          className="relative min-w-full"
          style={{ width: totalWidth }}
        >
          <div role="rowgroup" className="sticky top-0 z-10 bg-muted/90 backdrop-blur">
            <CsvGridRow
              {...rowProps(0)}
              values={header}
              frozen
              style={{ gridTemplateColumns: gridTemplate, height: ROW_HEIGHT }}
            />
            {Array.from({ length: frozenRowCount }, (_, index) => (
              <CsvGridRow
                key={index}
                {...rowProps(index + 1)}
                values={getRow(index) ?? sampleRows[index]}
                frozen
                style={{ gridTemplateColumns: gridTemplate, height: ROW_HEIGHT }}
              />
            ))}
          </div>
          <div
            className="relative"
            style={{ height: Math.max(0, rows.getTotalSize() - frozenHeight) }}
          >
            {virtualRows.map((virtualRow) => {
              const index = virtualRow.index + bodyStart
              return (
                <CsvGridRow
                  key={virtualRow.key}
                  {...rowProps(index + 1)}
                  values={getRow(index)}
                  style={{
                    gridTemplateColumns: gridTemplate,
                    height: ROW_HEIGHT,
                    width: totalWidth,
                    transform: `translateY(${virtualRow.start - frozenHeight}px)`
                  }}
                />
              )
            })}
          </div>
        </div>
      </div>
      {rowCount > SCROLL_WINDOW_ROWS && (
        <div className="flex items-center gap-2 border-t border-border px-3 py-1 text-xs text-muted-foreground">
          <Button
            variant="ghost"
            size="xs"
            disabled={windowStart === 0}
            onClick={() => moveWindow(Math.max(0, windowStart - SCROLL_WINDOW_ROWS))}
          >
            {t('csv.previousRows', 'Previous rows')}
          </Button>
          <span>
            {t('csv.rowWindow', 'Rows {{first}}–{{last}}', {
              first: (windowStart + 1).toLocaleString(intlLocale),
              last: Math.min(rowCount, windowStart + SCROLL_WINDOW_ROWS).toLocaleString(intlLocale)
            })}
          </span>
          <Button
            variant="ghost"
            size="xs"
            disabled={windowStart + SCROLL_WINDOW_ROWS >= rowCount}
            onClick={() => moveWindow(windowStart + SCROLL_WINDOW_ROWS)}
          >
            {t('csv.nextRows', 'Next rows')}
          </Button>
        </div>
      )}
    </>
  )
}
