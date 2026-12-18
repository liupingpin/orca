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

it('restores both scroll axes for the same cache key without sharing another key', async () => {
  const grid = (scrollCacheKey: string) => (
    <CsvGrid
      scrollCacheKey={scrollCacheKey}
      header={Array.from({ length: 40 }, (_, i) => `c${i}`)}
      rowCount={1000}
      columnCount={40}
      sampleRows={[]}
      getRow={(index) => [String(index)]}
    />
  )
  const first = render(grid('pane-a/file.csv'))
  const scroll = screen.getByTestId('csv-scroll')
  scroll.scrollTop = 2800
  scroll.scrollLeft = 960
  fireEvent.scroll(scroll)
  first.unmount()
  const second = render(grid('pane-a/file.csv'))
  await waitFor(() => expect(screen.getByTestId('csv-scroll').scrollTop).toBe(2800))
  expect(screen.getByTestId('csv-scroll').scrollLeft).toBe(960)
  second.unmount()
  render(grid('pane-b/file.csv'))
  expect(screen.getByTestId('csv-scroll').scrollTop).toBe(0)
  expect(screen.getByTestId('csv-scroll').scrollLeft).toBe(0)
})

it('pins the header plus the next two rows above the virtualized body, even scrolled far down', async () => {
  render(
    <CsvGrid
      header={['id']}
      rowCount={1000}
      columnCount={1}
      sampleRows={[['row-0'], ['row-1']]}
      getRow={(index) => [`row-${index}`]}
    />
  )
  const pinned = screen.getByRole('rowgroup')
  const pinnedRows = pinned.querySelectorAll('[role="row"]')
  expect(pinnedRows).toHaveLength(3)
  expect(pinnedRows[2]?.querySelector('[role="cell"]')?.textContent).toBe('row-1')
  const body = (): Element[] => screen.getAllByRole('row').filter((row) => !pinned.contains(row))
  expect(body()[0]?.querySelector('[role="rowheader"]')?.textContent).toBe('3')
  const scroll = screen.getByTestId('csv-scroll')
  scroll.scrollTop = 28 * 500
  fireEvent.scroll(scroll)
  await waitFor(() => expect(Number(body()[0]?.getAttribute('aria-rowindex'))).toBeGreaterThan(400))
  expect(pinned.querySelectorAll('[role="row"]')).toHaveLength(3)
})
