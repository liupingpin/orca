// @vitest-environment happy-dom

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchResult } from '../../../../../shared/file-search/code-search-types'
import QuickOpen from './QuickOpen'

const mocks = vi.hoisted(() => ({
  captureReturnFocus: vi.fn(),
  closeModal: vi.fn(),
  openFile: vi.fn(),
  setMarkdownViewMode: vi.fn(),
  setPendingEditorReveal: vi.fn(),
  showRightSidebarSearch: vi.fn(),
  skipReturnFocus: vi.fn(),
  openMatchResult: vi.fn(),
  searchRuntimeFiles: vi.fn(),
  fileListEnabled: new Array<boolean>()
}))

const storeState = {
  activeModal: 'quick-open',
  modalData: {},
  activeWorktreeId: 'worktree-1',
  closeModal: mocks.closeModal,
  openFile: mocks.openFile,
  setMarkdownViewMode: mocks.setMarkdownViewMode,
  setPendingEditorReveal: mocks.setPendingEditorReveal,
  showRightSidebarSearch: mocks.showRightSidebarSearch
}

vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    (selector: (state: typeof storeState) => unknown) => selector(storeState),
    { getState: () => storeState, subscribe: () => () => {} }
  )
}))

vi.mock('@/store/workspaces/selection/use-selected-worktree', () => ({
  useActiveWorktree: () => ({ id: 'worktree-1', path: '/repo' })
}))

vi.mock('@/lib/workspace/ownership/worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: () => null,
  getExecutionHostIdForWorktree: () => 'local'
}))

vi.mock('@/lib/workspace/ownership/resolve-owner', () => ({
  isTwinWorkspace: () => false
}))

vi.mock('@/lib/workspace/ownership/connection-context', () => ({
  getConnectionId: () => null
}))

vi.mock('@/runtime/files/search/runtime-file-search-client', () => ({
  searchRuntimeFiles: mocks.searchRuntimeFiles
}))

vi.mock('@/components/right-sidebar/file-explorer/content-search/search-match-open', () => ({
  openMatchResult: mocks.openMatchResult
}))

vi.mock('@/components/file-actions/quick-open/quick-open-file-list', () => ({
  useRuntimeFileListForWorktree: ({ enabled }: { enabled: boolean }) => {
    mocks.fileListEnabled.push(enabled)
    return {
      files: ['src/Button.tsx'],
      loading: false,
      loadError: null,
      truncated: false,
      recentError: null
    }
  }
}))

vi.mock('./quick-open-file-navigation', () => ({ openQuickOpenFile: vi.fn() }))

vi.mock('./use-quick-open-interaction', () => ({
  useQuickOpenInteraction: () => ({
    opening: false,
    invalidate: () => {},
    begin: () => ({ assertCurrent: () => {}, isCurrent: () => true, finish: () => {} })
  })
}))

vi.mock('./use-quick-open-workspace-symbols', () => ({
  openWorkspaceSymbolHit: vi.fn(),
  useQuickOpenWorkspaceSymbols: () => ({
    symbols: [],
    loading: false,
    error: null,
    runtimeEnvironmentId: null
  })
}))

vi.mock('@/lib/files/search/quick-open-file-history', () => ({
  useQuickOpenHistory: () => []
}))

vi.mock('@/runtime/hosts/platform/worktree-host-folds-unicode-spellings', () => ({
  worktreeHostFoldsUnicodeSpellings: () => false
}))

vi.mock('@/lib/pane-manager/pane-focus/useModalReturnFocus', () => ({
  useModalReturnFocus: () => ({
    captureReturnFocus: mocks.captureReturnFocus,
    skipReturnFocus: mocks.skipReturnFocus
  })
}))

vi.mock('@/components/icons/FileTypeIcon', () => ({
  FileTypeIcon: () => <span />
}))

vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: () => null
}))

vi.mock('@/components/ui/command', () => ({
  CommandDialog: ({ children, open }: { children: ReactNode; open: boolean }) =>
    open ? <div>{children}</div> : null,
  CommandEmpty: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CommandInput: ({
    onValueChange,
    value,
    placeholder,
    trailing
  }: {
    onValueChange: (value: string) => void
    value: string
    placeholder?: string
    trailing?: ReactNode
  }) => (
    <div>
      <input
        data-quick-open-input
        placeholder={placeholder}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
      />
      {trailing}
    </div>
  ),
  CommandGroup: ({ children, heading }: { children: ReactNode; heading: ReactNode }) => (
    <div data-command-group>
      <div data-command-group-heading>{heading}</div>
      {children}
    </div>
  ),
  CommandItem: ({
    children,
    onSelect,
    value
  }: {
    children: ReactNode
    onSelect: () => void
    value: string
  }) => (
    <button data-command-value={value} onClick={onSelect} type="button">
      {children}
    </button>
  ),
  CommandList: ({ children }: { children: ReactNode }) => <div>{children}</div>
}))

const SEARCH_RESULT: SearchResult = {
  files: [
    {
      filePath: '/repo/src/dispatch/CallbackBuilder.java',
      relativePath: 'src/dispatch/CallbackBuilder.java',
      matches: [
        {
          line: 12,
          column: 28,
          matchLength: 7,
          lineContent: 'static final String SOURCE_PRIMARY = "304";'
        },
        { line: 40, column: 12, matchLength: 7, lineContent: 'if (SOURCE_PRIMARY.equals(id)) {' }
      ]
    },
    {
      filePath: '/repo/src/process/Handler.java',
      relativePath: 'src/process/Handler.java',
      matches: [{ line: 3, column: 5, matchLength: 7, lineContent: 'MiniPrimaryHandler.run();' }]
    }
  ],
  totalMatches: 3,
  truncated: false
}

async function typeQuery(container: HTMLElement, value: string): Promise<void> {
  const input = container.querySelector<HTMLInputElement>('[data-quick-open-input]')
  expect(input).not.toBeNull()
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setValue?.call(input, value)
    input?.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()
  })
}

async function flushDebounce(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250)
  })
}

function click(element: Element | null | undefined): void {
  expect(element).toBeTruthy()
  act(() => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

describe('QuickOpen % text search', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    vi.clearAllMocks()
    mocks.fileListEnabled.length = 0
    mocks.searchRuntimeFiles.mockResolvedValue(SEARCH_RESULT)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root.render(<QuickOpen />)
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
  })

  it('mentions the % prefix in the placeholder', () => {
    const input = container.querySelector<HTMLInputElement>('[data-quick-open-input]')
    expect(input?.placeholder).toContain('%')
  })

  it('searches file contents for the text after % and pauses the file listing', async () => {
    await typeQuery(container, '%primary')
    await flushDebounce()

    expect(mocks.searchRuntimeFiles).toHaveBeenCalledTimes(1)
    expect(mocks.searchRuntimeFiles).toHaveBeenCalledWith(
      expect.objectContaining({ worktreeId: 'worktree-1', worktreePath: '/repo' }),
      expect.objectContaining({
        query: 'primary',
        rootPath: '/repo',
        caseSensitive: false,
        wholeWord: false,
        useRegex: false,
        maxResults: 100,
        searchLane: 'quick-open'
      }),
      expect.any(AbortSignal)
    )
    expect(mocks.fileListEnabled.at(-1)).toBe(false)
  })

  it('only searches the latest query while typing', async () => {
    await typeQuery(container, '%pri')
    await typeQuery(container, '%primary')
    await flushDebounce()

    expect(mocks.searchRuntimeFiles).toHaveBeenCalledTimes(1)
    expect(mocks.searchRuntimeFiles.mock.calls[0][1].query).toBe('primary')
  })

  it('keeps the previous matches listed while the next query debounces', async () => {
    await typeQuery(container, '%primary')
    await flushDebounce()
    await typeQuery(container, '%primary.')

    expect(container.querySelectorAll('[data-command-value]')).toHaveLength(3)
    expect(container.textContent).not.toContain('Searching...')
  })

  it('groups matches under their file and highlights the matched text', async () => {
    await typeQuery(container, '%primary')
    await flushDebounce()

    const groups = container.querySelectorAll('[data-command-group]')
    expect(groups).toHaveLength(2)
    expect(groups[0].querySelector('[data-command-group-heading]')?.textContent).toContain(
      'CallbackBuilder.java'
    )
    expect(groups[0].querySelectorAll('[data-command-value]')).toHaveLength(2)
    expect(container.querySelector('.bg-annotation-highlight\\/30')?.textContent).toBe('PRIMARY')
  })

  it('opens the selected match at its line through the search reveal path', async () => {
    await typeQuery(container, '%primary')
    await flushDebounce()

    click(container.querySelectorAll('[data-command-value]')[1])

    expect(mocks.skipReturnFocus).toHaveBeenCalled()
    expect(mocks.closeModal).toHaveBeenCalled()
    expect(mocks.openMatchResult).toHaveBeenCalledWith(
      expect.objectContaining({
        resultOwner: expect.objectContaining({
          worktreeId: 'worktree-1',
          runtimeEnvironmentId: null,
          rootPath: '/repo'
        }),
        fileResult: SEARCH_RESULT.files[0],
        match: SEARCH_RESULT.files[0].matches[1]
      })
    )
  })

  it('opens the file when its header is clicked', async () => {
    await typeQuery(container, '%primary')
    await flushDebounce()

    click(container.querySelectorAll('[data-command-group-heading] button')[1])

    expect(mocks.openFile).toHaveBeenCalledWith(
      expect.objectContaining({
        filePath: '/repo/src/process/Handler.java',
        relativePath: 'src/process/Handler.java',
        worktreeId: 'worktree-1'
      }),
      { suppressActiveRuntimeFallback: true }
    )
  })

  it('hands the query to the Search view', async () => {
    await typeQuery(container, '%primary')

    click(container.querySelector('[aria-label="Open in Search View"]'))

    expect(mocks.closeModal).toHaveBeenCalled()
    expect(mocks.showRightSidebarSearch).toHaveBeenCalledWith({ query: 'primary' })
  })

  it('shows the search failure instead of an empty list', async () => {
    mocks.searchRuntimeFiles.mockRejectedValue(new Error('rg exploded'))
    await typeQuery(container, '%primary')
    await flushDebounce()

    expect(container.textContent).toContain('rg exploded')
    expect(container.textContent).not.toContain('No matching text.')
  })

  it('prompts for text after a bare %', async () => {
    await typeQuery(container, '%')
    await flushDebounce()

    expect(mocks.searchRuntimeFiles).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Type after % to search file contents.')
  })

  it('keeps plain queries on the file list', async () => {
    await typeQuery(container, 'Button')
    await flushDebounce()

    expect(mocks.searchRuntimeFiles).not.toHaveBeenCalled()
    expect(mocks.fileListEnabled.at(-1)).toBe(true)
    expect(container.querySelector('[data-command-value="src/Button.tsx"]')).not.toBeNull()
  })
})
