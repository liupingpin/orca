import { defaultRangeExtractor, type Range, type VirtualItem } from '@tanstack/react-virtual'

// Leading CSV columns are usually the row key (id, sub-id), so they stay pinned on horizontal scroll.
export const CSV_FROZEN_COLUMN_COUNT = 2

/** Keep the frozen columns mounted even after they scroll out of the virtual window. */
export function csvPinnedColumnRange(range: Range): number[] {
  return [
    ...new Set([
      ...Array.from(
        { length: Math.min(CSV_FROZEN_COLUMN_COUNT, range.count) },
        (_, index) => index
      ),
      ...defaultRangeExtractor(range)
    ])
  ].sort((a, b) => a - b)
}

/** Grid template with the virtualization gap placed after the frozen columns instead of before all columns. */
export function csvFrozenGridLayout(
  columns: VirtualItem[],
  rowNumberWidth: number,
  totalWidth: number
): { template: string; firstScrollable: number | undefined } {
  const firstScrollable = columns.find((column) => column.index >= CSV_FROZEN_COLUMN_COUNT)
  const frozenEnd =
    columns.findLast((column) => column.index < CSV_FROZEN_COLUMN_COUNT)?.end ?? rowNumberWidth
  const gap = Math.max(0, (firstScrollable?.start ?? frozenEnd) - frozenEnd)
  const tracks = columns
    .map((column) => `${column === firstScrollable ? `${gap}px ` : ''}${column.size}px`)
    .join(' ')
  const trailing = Math.max(0, totalWidth - (columns.at(-1)?.end ?? rowNumberWidth))
  return {
    firstScrollable: firstScrollable?.index,
    template: `${rowNumberWidth}px ${tracks} ${trailing}px`
  }
}
