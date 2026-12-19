import { useEffect, useState } from 'react'
import { translate } from '@/i18n/i18n'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import { RuntimeRpcDeadlineError } from '@/runtime/rpc/calls/abortable-runtime-environment-call'
import { runtimeTargetForOwnerEnvironment } from '@/runtime/rpc/targets/runtime-client-target'
import { getRuntimeFileSearchRejectedField } from '@/runtime/files/search/runtime-file-search-bounds'
import { searchRuntimeFiles } from '@/runtime/files/search/runtime-file-search-client'
import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import { isTwinWorkspace } from '@/lib/workspace/ownership/resolve-owner'
import {
  getExecutionHostIdForWorktree,
  runtimeEnvironmentIdOrLocalUnlessTwin
} from '@/lib/workspace/ownership/worktree-runtime-owner'
import {
  createFileSearchResultOwner,
  type FileSearchResultOwner
} from '@/lib/files/search/file-search-result-owner'
import {
  getTextSearchTimeoutMessage,
  getTextSearchTooLongMessage
} from '@/components/right-sidebar/file-explorer/content-search/text-search-messages'
import { useAppStore } from '@/store'
import { getWorkspaceSearchExcludedPathsForRoot } from '@/store/workspaces/excluded-paths/workspace-excluded-paths-selector'
import { getFileSearchRequestPatterns } from '@/components/right-sidebar/file-explorer/content-search/file-search-request-patterns'
import type { SearchResult } from '../../../../../shared/file-search/code-search-types'

export const QUICK_OPEN_TEXT_SEARCH_PREFIX = '%'
export const QUICK_OPEN_TEXT_SEARCH_MAX_RESULTS = 100
const QUICK_OPEN_TEXT_SEARCH_DEBOUNCE_MS = 200

/** Text after the `%` prefix (VS Code's quick text search), or null when the query is a file query. */
export function getQuickOpenTextSearchQuery(query: string): string | null {
  return query.startsWith(QUICK_OPEN_TEXT_SEARCH_PREFIX)
    ? query.slice(QUICK_OPEN_TEXT_SEARCH_PREFIX.length)
    : null
}

export type QuickOpenTextSearchOutcome = {
  result: SearchResult | null
  error: string | null
  // Why: results can outlive the selected worktree; opening must reuse the route that produced them.
  owner: FileSearchResultOwner | null
}

type QuickOpenTextSearchRequest = {
  worktreeId: string
  worktreePath: string
  query: string
  runtimeEnvironmentId: string | null
  executionHostId: string
  ownerIsTwin: boolean
}

export async function runQuickOpenTextSearch(
  request: QuickOpenTextSearchRequest,
  signal: AbortSignal
): Promise<QuickOpenTextSearchOutcome> {
  const { worktreeId, worktreePath, query, runtimeEnvironmentId, executionHostId } = request
  // Why: a workspace two hosts publish names no owner, so either host's results would mislead.
  if (request.ownerIsTwin) {
    return {
      result: null,
      error: translate('fileSearch.unavailable', 'Not available here'),
      owner: null
    }
  }
  const owner = createFileSearchResultOwner(worktreeId, runtimeEnvironmentId, {
    rootPath: worktreePath,
    executionHostId
  })
  // Workspace exclusions ride the exclude field, capped so it can never reject the search.
  const { excludePattern } = getFileSearchRequestPatterns(
    undefined,
    getWorkspaceSearchExcludedPathsForRoot(useAppStore.getState(), worktreeId, worktreePath)
  )
  const rejectedField = getRuntimeFileSearchRejectedField({ query, excludePattern })
  if (rejectedField) {
    return { result: null, error: getTextSearchTooLongMessage(rejectedField), owner }
  }
  try {
    const result = await searchRuntimeFiles(
      {
        target: runtimeTargetForOwnerEnvironment(runtimeEnvironmentId),
        worktreeId,
        worktreePath,
        connectionId: getConnectionId(worktreeId) ?? undefined
      },
      {
        query,
        rootPath: worktreePath,
        caseSensitive: false,
        wholeWord: false,
        useRegex: false,
        excludePattern,
        maxResults: QUICK_OPEN_TEXT_SEARCH_MAX_RESULTS,
        // Why: the main process single-flights searches per lane and root; its own lane keeps
        // Quick Open from cancelling (or being cancelled by) the sidebar search.
        searchLane: 'quick-open'
      },
      signal
    )
    return { result, error: null, owner }
  } catch (err) {
    return {
      result: null,
      error:
        err instanceof RuntimeRpcDeadlineError
          ? getTextSearchTimeoutMessage()
          : (readIpcErrorDetail(err) ??
            translate('fileSearch.failed', 'Search failed. Try again.')),
      owner
    }
  }
}

export type QuickOpenTextSearchState = QuickOpenTextSearchOutcome & { loading: boolean }

type SettledTextSearch = QuickOpenTextSearchOutcome & { key: string }

const IDLE_STATE: QuickOpenTextSearchState = {
  result: null,
  error: null,
  owner: null,
  loading: false
}

const NO_SETTLED_SEARCH: SettledTextSearch = { key: '', result: null, error: null, owner: null }

/** Debounced content search for Quick Open's `%` mode; earlier matches stay shown while typing. */
export function useQuickOpenTextSearch({
  enabled,
  worktreeId,
  worktreePath,
  query
}: {
  enabled: boolean
  worktreeId: string | null
  worktreePath: string | null
  query: string
}): QuickOpenTextSearchState {
  const runtimeEnvironmentId = useAppStore((state) =>
    runtimeEnvironmentIdOrLocalUnlessTwin(state, worktreeId)
  )
  const executionHostId = useAppStore((state) => getExecutionHostIdForWorktree(state, worktreeId))
  const ownerIsTwin = useAppStore((state) => isTwinWorkspace(state, worktreeId))
  const trimmed = query.trim()
  const requestKey =
    enabled && worktreeId && worktreePath && trimmed
      ? [
          worktreeId,
          runtimeEnvironmentId ?? 'local',
          executionHostId,
          ownerIsTwin ? 'twin' : '',
          worktreePath,
          trimmed
        ].join('\0')
      : ''
  const [settled, setSettled] = useState<SettledTextSearch>(NO_SETTLED_SEARCH)

  useEffect(() => {
    if (!requestKey || !worktreeId || !worktreePath) {
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void runQuickOpenTextSearch(
        {
          worktreeId,
          worktreePath,
          query: trimmed,
          runtimeEnvironmentId,
          executionHostId,
          ownerIsTwin
        },
        controller.signal
      ).then((outcome) => {
        if (!controller.signal.aborted) {
          setSettled({ key: requestKey, ...outcome })
        }
      })
    }, QUICK_OPEN_TEXT_SEARCH_DEBOUNCE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [
    requestKey,
    worktreeId,
    worktreePath,
    trimmed,
    runtimeEnvironmentId,
    executionHostId,
    ownerIsTwin
  ])

  if (!requestKey) {
    return IDLE_STATE
  }
  const isCurrent = settled.key === requestKey
  // Why: keep the previous matches on screen while typing so the list doesn't flash empty.
  return {
    result: settled.result,
    error: isCurrent ? settled.error : null,
    owner: settled.owner,
    loading: !isCurrent
  }
}
