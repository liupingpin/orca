import { useCallback, useRef } from 'react'
import { useAppStore } from '@/store'
import type { FileSearchResultOwner } from '@/lib/files/search/file-search-result-owner'
import { openMatchResult } from '@/components/right-sidebar/file-explorer/content-search/search-match-open'
import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'
import type {
  SearchFileResult,
  SearchMatch
} from '../../../../../shared/file-search/code-search-types'

/** What Quick Open does with a `%` result; each closes the dialog without restoring focus first. */
export function useQuickOpenTextSearchActions({
  owner,
  textQuery,
  skipReturnFocus
}: {
  owner: FileSearchResultOwner | null
  textQuery: string | null
  skipReturnFocus: () => void
}): {
  openMatch: (file: SearchFileResult, match: SearchMatch) => void
  openFile: (file: SearchFileResult) => void
  openInSearchView: () => void
} {
  const openFileInStore = useAppStore((s) => s.openFile)
  const setMarkdownViewMode = useAppStore((s) => s.setMarkdownViewMode)
  const setPendingEditorReveal = useAppStore((s) => s.setPendingEditorReveal)
  const showRightSidebarSearch = useAppStore((s) => s.showRightSidebarSearch)
  const closeModal = useAppStore((s) => s.closeModal)
  const closeDialog = useCallback(() => {
    skipReturnFocus()
    closeModal()
  }, [closeModal, skipReturnFocus])
  const revealRafRef = useRef<number | null>(null)
  const revealInnerRafRef = useRef<number | null>(null)

  const openMatch = useCallback(
    (fileResult: SearchFileResult, match: SearchMatch) => {
      if (!owner) {
        return
      }
      closeDialog()
      // Why: the sidebar's reveal path, so a Quick Open hit lands on the line exactly like a sidebar one.
      openMatchResult({
        resultOwner: owner,
        fileResult,
        match,
        openFile: openFileInStore,
        setMarkdownViewMode,
        setPendingEditorReveal,
        revealRafRef,
        revealInnerRafRef
      })
    },
    [closeDialog, openFileInStore, owner, setMarkdownViewMode, setPendingEditorReveal]
  )

  const openFile = useCallback(
    (fileResult: SearchFileResult) => {
      if (!owner) {
        return
      }
      closeDialog()
      openFileInStore(
        {
          filePath: fileResult.filePath,
          relativePath: fileResult.relativePath,
          worktreeId: owner.worktreeId,
          runtimeEnvironmentId: owner.runtimeEnvironmentId,
          language: detectLanguage(fileResult.relativePath),
          mode: 'edit'
        },
        { suppressActiveRuntimeFallback: owner.runtimeEnvironmentId === null }
      )
    },
    [closeDialog, openFileInStore, owner]
  )

  const openInSearchView = useCallback(() => {
    const searchQuery = textQuery?.trim()
    if (!searchQuery) {
      return
    }
    // Why: the sidebar search takes focus once seeded; don't restore it to the previous surface.
    closeDialog()
    showRightSidebarSearch({ query: searchQuery })
  }, [closeDialog, showRightSidebarSearch, textQuery])

  return { openMatch, openFile, openInSearchView }
}
