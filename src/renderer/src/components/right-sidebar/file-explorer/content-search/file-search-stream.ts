import { useMemo, useRef } from 'react'
import { useAppStore } from '@/store/index'
import type {
  SearchFileResult,
  SearchResult
} from '../../../../../../shared/file-search/code-search-types'
import { createLeadingTrailingThrottle } from '../../../../../../shared/concurrency/leading-trailing-throttle'
import { SEARCH_PROGRESS_INTERVAL_MS } from '../../../../../../shared/file-search/text-search-progress-batches'
import { FileSearchStreamState } from './file-search-stream-state'

type ShownStream = { worktreeId: string; results: SearchResult }

export type FileSearchStream = {
  /** Feeds one root's completed files; ignored once closed or no longer publishable. */
  progressFor: (rootPath: string) => (files: SearchFileResult[]) => void
  /** Stops repaints so a trailing one cannot overwrite the settled result or error. */
  close: () => void
}

/**
 * Streams a running text search into the panel. Results already shown by a search that was cut
 * off before it settled are marked truncated, so a partial list never reads as complete.
 */
export function useFileSearchStreams(
  activeWorktreeId: string | null,
  updateActiveSearchState: (updates: { results: SearchResult; loading: boolean }) => void
): {
  start: (args: {
    rootPaths: readonly string[]
    maxFiles: number
    canPublish: () => boolean
    publish: (results: SearchResult) => void
  }) => FileSearchStream
  markShownTruncated: () => void
} {
  // Kept from whichever search published it, so a superseded search's partial list is still found.
  const shownRef = useRef<ShownStream | null>(null)
  return useMemo(
    () => ({
      start: ({ rootPaths, maxFiles, canPublish, publish }) => {
        const state = new FileSearchStreamState(rootPaths)
        let closed = false
        const repaint = createLeadingTrailingThrottle(SEARCH_PROGRESS_INTERVAL_MS, () => {
          if (closed || !activeWorktreeId || !canPublish()) {
            return
          }
          const results = state.snapshot(maxFiles)
          publish(results)
          shownRef.current = { worktreeId: activeWorktreeId, results }
        })
        return {
          progressFor: (rootPath) => (files) => {
            if (closed || files.length === 0 || !canPublish()) {
              return
            }
            state.add(rootPath, files)
            repaint.schedule()
          },
          close: () => {
            closed = true
            repaint.cancel()
          }
        }
      },
      markShownTruncated: () => {
        const shown = shownRef.current
        shownRef.current = null
        // A settled commit or a store action (clear, seed) replaces the list without this ref.
        if (
          shown &&
          shown.worktreeId === activeWorktreeId &&
          useAppStore.getState().fileSearchStateByWorktree[shown.worktreeId]?.results ===
            shown.results
        ) {
          // Not loading: the rows are no longer the running scan's, so pending hides them again.
          updateActiveSearchState({
            results: { ...shown.results, truncated: true },
            loading: false
          })
        }
      }
    }),
    [activeWorktreeId, updateActiveSearchState]
  )
}
