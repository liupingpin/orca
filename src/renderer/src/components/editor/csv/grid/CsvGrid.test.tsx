// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CsvGrid } from './CsvGrid'
import type * as VirtualLibrary from '@tanstack/react-virtual'

vi.mock('@tanstack/react-virtual', async (importOriginal) => {
  const original = await importOriginal<typeof VirtualLibrary>()
  return {
    ...original,
    useVirtualizer: (options: Parameters<typeof original.useVirtualizer>[0]) =>
      original.useVirtualizer({
        ...options,
        initialRect: { width: 500, height: 300 },
        observeElementRect: (_instance, callback) => {
          callback({ width: 500, height: 300 })
          return () => {}
        },
        observeElementOffset: (instance, callback) => {
          const element = instance.scrollElement
          const onScroll = (): void =>
            callback(
              (instance.options.horizontal ? element?.scrollLeft : element?.scrollTop) ?? 0,
              false
            )
          element?.addEventListener('scroll', onScroll)
          onScroll()
          return () => element?.removeEventListener('scroll', onScroll)
        }
      })
  }
})
afterEach(cleanup)

it('keeps the first two columns mounted and pinned after scrolling far right', async () => {
  render(
    <CsvGrid
      header={Array.from({ length: 2000 }, (_, i) => `column-${i}`)}
      rowCount={100}
      columnCount={2000}
      sampleRows={[]}
      getRow={(index) => [String(index)]}
    />
  )
  const scroll = screen.getByTestId('csv-scroll')
  scroll.scrollLeft = 80 * 1500
  fireEvent.scroll(scroll)
  await waitFor(() =>
    expect(
      Number(screen.getAllByRole('columnheader').at(-1)?.getAttribute('aria-colindex'))
    ).toBeGreaterThan(1000)
  )
  expect(screen.getByRole('columnheader', { name: 'column-0' }).style.position).toBe('sticky')
  expect(screen.getByRole('columnheader', { name: 'column-1' }).style.position).toBe('sticky')
  expect(screen.getAllByRole('columnheader').at(-1)?.style.position).toBe('')
  const template = screen.getAllByRole('row')[0]?.style.gridTemplateColumns
  expect(
    screen.getAllByRole('row').every((row) => row.style.gridTemplateColumns === template)
  ).toBe(true)
})

it('moves frozen column offsets with manual resize', async () => {
  render(
    <CsvGrid
      header={['id', 'key', 'value']}
      rowCount={4}
      columnCount={3}
      sampleRows={[]}
      getRow={() => ['a', 'b', 'c']}
    />
  )
  expect(screen.getByRole('columnheader', { name: 'key' }).style.left).toBe('128px')
  fireEvent.keyDown(screen.getByRole('separator', { name: 'Resize column 1' }), {
    key: 'ArrowRight',
    shiftKey: true
  })
  await waitFor(() =>
    expect(screen.getByRole('columnheader', { name: 'key' }).style.left).toBe('168px')
  )
  for (const cell of screen.getAllByRole('cell', { name: 'b' })) {
    expect(cell.style.left).toBe('168px')
  }
  expect(screen.getAllByRole('cell', { name: 'c' })[0]?.style.position).toBe('')
})
