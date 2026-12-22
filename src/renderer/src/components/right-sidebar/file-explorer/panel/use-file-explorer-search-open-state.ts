import { useCallback, useId, useRef, useState, type RefObject } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { FileExplorerSearchControl } from '../combined-search/FileExplorerSearchPane'
import type { OpenExplorerSearchOptions } from '../selection/file-explorer-search-shortcut'

type FileExplorerSearchOpenState = {
  searchOpen: boolean
  searchRegionId: string
  searchToggleRef: RefObject<HTMLButtonElement | null>
  searchControlRef: RefObject<FileExplorerSearchControl | null>
  clearSearch: () => void
  refreshSearch: () => void
  openSearch: (options?: OpenExplorerSearchOptions) => void
  closeSearch: (restoreFocus?: boolean) => void
  toggleSearch: () => void
}

/** Whether the combined search field is open for the active worktree, and the actions that drive it. */
export function useFileExplorerSearchOpenState(
  activeWorktreeId: string | null,
  searchActive: boolean
): FileExplorerSearchOpenState {
  const hasPendingSearchTrigger = useAppStoreKey('fileSearchStateByWorktree', (byWorktree) => {
    const state = activeWorktreeId ? byWorktree[activeWorktreeId] : undefined
    return state?.seedRequestId !== undefined || state?.focusRequestId !== undefined
  })
  const [searchOpenState, setSearchOpenState] = useState<{
    worktreeId: string | null
    open: boolean
  }>(() => ({ worktreeId: activeWorktreeId, open: searchActive || hasPendingSearchTrigger }))
  if (searchOpenState.worktreeId !== activeWorktreeId) {
    setSearchOpenState({
      worktreeId: activeWorktreeId,
      open: searchActive || hasPendingSearchTrigger
    })
  } else if (hasPendingSearchTrigger && !searchOpenState.open) {
    setSearchOpenState({ worktreeId: activeWorktreeId, open: true })
  }
  const searchOpen =
    searchOpenState.worktreeId === activeWorktreeId
      ? searchOpenState.open || hasPendingSearchTrigger
      : searchActive || hasPendingSearchTrigger
  const searchRegionId = useId()
  const searchToggleRef = useRef<HTMLButtonElement>(null)
  const searchControlRef = useRef<FileExplorerSearchControl>(null)
  const clearSearch = useCallback(() => searchControlRef.current?.clear(), [])
  const refreshSearch = useCallback(() => searchControlRef.current?.refresh(), [])
  const openSearch = useCallback(
    (options?: OpenExplorerSearchOptions) => {
      setSearchOpenState({ worktreeId: activeWorktreeId, open: true })
      searchControlRef.current?.open(options)
    },
    [activeWorktreeId]
  )
  const closeSearch = useCallback(
    (restoreFocus = true) => {
      setSearchOpenState({ worktreeId: activeWorktreeId, open: false })
      if (restoreFocus) {
        searchToggleRef.current?.focus({ preventScroll: true })
      }
    },
    [activeWorktreeId]
  )
  const toggleSearch = useCallback(() => {
    if (searchOpen) {
      searchControlRef.current?.clear()
      setSearchOpenState({ worktreeId: activeWorktreeId, open: false })
    } else {
      openSearch()
    }
  }, [activeWorktreeId, openSearch, searchOpen])
  return {
    searchOpen,
    searchRegionId,
    searchToggleRef,
    searchControlRef,
    clearSearch,
    refreshSearch,
    openSearch,
    closeSearch,
    toggleSearch
  }
}
