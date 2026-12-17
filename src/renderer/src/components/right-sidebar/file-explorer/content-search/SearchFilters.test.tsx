// @vitest-environment happy-dom

import { act, useEffect, useRef } from 'react'
import type React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  lastUsedFileSearchFilter,
  readFileSearchFilterHistory,
  recordFileSearchFilterHistory
} from '@/lib/files/search/file-search-filter-history'

// Why: Radix menus need real pointer events; the stub opens on mount so the items render.
vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({
    children,
    onOpenChange
  }: {
    children: React.ReactNode
    onOpenChange?: (open: boolean) => void
  }) => {
    // Why: the component recreates its handler per render; fire once like a real open would.
    const opened = useRef(false)
    useEffect(() => {
      if (!opened.current) {
        opened.current = true
        onOpenChange?.(true)
      }
    }, [onOpenChange])
    return <>{children}</>
  },
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => (
    <div data-menu="">{children}</div>
  ),
  DropdownMenuItem: ({
    children,
    onSelect,
    disabled
  }: {
    children: React.ReactNode
    onSelect?: () => void
    disabled?: boolean
  }) => (
    <button type="button" data-menu-item="" disabled={disabled} onClick={() => onSelect?.()}>
      {children}
    </button>
  )
}))

import { SearchFilters } from './SearchFilters'

let container: HTMLDivElement
let root: Root

function render(props: Partial<React.ComponentProps<typeof SearchFilters>> = {}): void {
  act(() => {
    root.render(
      <SearchFilters
        open
        includePattern=""
        excludePattern=""
        onIncludeChange={() => {}}
        onExcludeChange={() => {}}
        {...props}
      />
    )
  })
}

function inputs(): HTMLInputElement[] {
  return Array.from(container.querySelectorAll('input'))
}

beforeEach(() => {
  window.localStorage.clear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SearchFilters', () => {
  it('records the include pattern when the field is left and the exclude pattern on Enter', () => {
    render({ includePattern: '*.go', excludePattern: 'z.*.go' })
    const [include, exclude] = inputs()
    act(() => {
      include.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(readFileSearchFilterHistory('include')).toEqual(['*.go'])
    expect(readFileSearchFilterHistory('exclude')).toEqual([])
    act(() => {
      exclude.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(readFileSearchFilterHistory('exclude')).toEqual(['z.*.go'])
  })

  it('lists recent patterns per field and fills the field with the chosen one', () => {
    recordFileSearchFilterHistory('include', '*.ts')
    recordFileSearchFilterHistory('include', '*.go')
    recordFileSearchFilterHistory('exclude', 'dist/**')
    const onIncludeChange = vi.fn()
    const onExcludeChange = vi.fn()
    render({ onIncludeChange, onExcludeChange })
    const menus = Array.from(container.querySelectorAll('[data-menu]'))
    expect(menus).toHaveLength(2)
    const includeItems = Array.from(
      menus[0].querySelectorAll<HTMLButtonElement>('[data-menu-item]')
    )
    expect(includeItems.map((item) => item.textContent)).toEqual(['*.go', '*.ts'])
    expect(
      Array.from(menus[1].querySelectorAll('[data-menu-item]')).map((item) => item.textContent)
    ).toEqual(['dist/**'])
    act(() => {
      includeItems[1].click()
    })
    expect(onIncludeChange).toHaveBeenCalledWith('*.ts')
    expect(onExcludeChange).not.toHaveBeenCalled()
    expect(readFileSearchFilterHistory('include')).toEqual(['*.ts', '*.go'])
  })

  it('records what the fields were left with when they unmount, including a cleared field', () => {
    recordFileSearchFilterHistory('include', '*.go')
    render({ includePattern: '', excludePattern: 'dist/**' })
    act(() => root.unmount())
    root = createRoot(container)
    expect(readFileSearchFilterHistory('include')).toEqual(['*.go'])
    expect(lastUsedFileSearchFilter('include')).toBe('')
    expect(lastUsedFileSearchFilter('exclude')).toBe('dist/**')
  })

  it('shows a disabled placeholder row when nothing was used yet', () => {
    render()
    const items = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-menu-item]'))
    expect(items).toHaveLength(2)
    expect(items.every((item) => item.disabled)).toBe(true)
    expect(items[0].textContent).toBe('No recent patterns')
  })
})
