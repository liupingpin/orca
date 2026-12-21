// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CsvViewer from './CsvViewer'

const scrollToIndex = vi.hoisted(() => vi.fn())

vi.mock('@tanstack/react-virtual', () => ({
  defaultRangeExtractor: ({ startIndex, endIndex }: { startIndex: number; endIndex: number }) =>
    Array.from({ length: endIndex - startIndex + 1 }, (_, index) => startIndex + index),
  useVirtualizer: ({
    count,
    estimateSize,
    paddingStart = 0
  }: {
    count: number
    estimateSize: (index: number) => number
    paddingStart?: number
  }) => ({
    getVirtualItems: () =>
      Array.from({ length: Math.min(count, 20) }, (_, index) => ({
        index,
        key: index,
        start: paddingStart + index * estimateSize(index),
        size: estimateSize(index),
        end: paddingStart + (index + 1) * estimateSize(index)
      })),
    getTotalSize: () => paddingStart + count * estimateSize(0),
    resizeItem: vi.fn(),
    measure: vi.fn(),
    scrollToIndex
  })
}))

afterEach(() => {
  cleanup()
  scrollToIndex.mockClear()
  localStorage.clear()
})

const SOURCE = 'id,name\n1,alpha\n2,beta\n3,gamma\n4,delta\n'

function viewer(
  reveal: { line: number; column: number; canApply?: () => boolean } | null,
  onRevealApplied = vi.fn(),
  editable = true
) {
  return (
    <CsvViewer
      content={SOURCE}
      filePath="search.csv"
      viewStateOwner={{ fileId: 'csv-search-reveal', tabId: 'csv-search-reveal' }}
      onContentChange={editable ? vi.fn() : undefined}
      reveal={reveal}
      onRevealApplied={onRevealApplied}
    />
  )
}

const filterInput = (): HTMLInputElement =>
  screen.getByRole<HTMLInputElement>('textbox', { name: 'Filter rows' })
const cell = (name: string): HTMLElement => screen.getByRole('gridcell', { name })

describe('CSV search reveal', () => {
  it('selects, centers and focuses the cell holding the match, then reports it applied', () => {
    const applied = vi.fn()
    const reveal = { line: 5, column: 3 }
    render(viewer(reveal, applied))
    expect(cell('delta').getAttribute('data-active')).toBe('true')
    expect(document.activeElement).toBe(screen.getByTestId('csv-grid'))
    // Row 4 is the body's second row: the first two data rows are pinned under the header.
    expect(scrollToIndex).toHaveBeenCalledWith(1, { align: 'center' })
    expect(applied).toHaveBeenCalledExactlyOnceWith(reveal)
  })

  it('clears a row filter that hides the matched row', () => {
    const { rerender } = render(viewer(null))
    fireEvent.change(filterInput(), { target: { value: 'alpha' } })
    expect(screen.queryByRole('gridcell', { name: 'delta' })).toBeNull()
    rerender(viewer({ line: 5, column: 3 }))
    expect(filterInput().value).toBe('')
    expect(cell('delta').getAttribute('data-active')).toBe('true')
  })

  it('keeps a filter that still shows the matched row', () => {
    const { rerender } = render(viewer(null))
    fireEvent.change(filterInput(), { target: { value: 'delta' } })
    rerender(viewer({ line: 5, column: 3 }))
    expect(filterInput().value).toBe('delta')
    expect(cell('delta').getAttribute('data-active')).toBe('true')
  })

  it('leaves the reveal pending when it cannot apply yet or the table is read-only', () => {
    const applied = vi.fn()
    const { unmount } = render(viewer({ line: 5, column: 3, canApply: () => false }, applied))
    unmount()
    render(viewer({ line: 5, column: 3 }, applied, false))
    expect(applied).not.toHaveBeenCalled()
  })
})
