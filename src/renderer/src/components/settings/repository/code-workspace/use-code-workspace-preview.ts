import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { getConnectionIdForFileFromState } from '@/lib/workspace/ownership/connection-owner-resolution'
import { getRuntimeTargetForFileOwner } from '@/lib/files/access/file-owner-runtime-target'
import { cancelRuntimeFileList } from '@/runtime/files/search/runtime-file-search-client'
import { useAppStore } from '@/store/index'
import type { CodeWorkspaceSnapshot } from '@/store/slices/code-workspace/code-workspace-slice'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { getWorkspaceExcludeRoot } from '@/store/workspaces/excluded-paths/workspace-exclude-root'
import {
  findCodeWorkspaceFiles,
  listCodeWorkspaceCandidates,
  listCodeWorkspaceChoices,
  readCodeWorkspaceSnapshot,
  resolveCodeWorkspaceFileContext,
  type CodeWorkspaceFileContext,
  type CodeWorkspaceFileSearch
} from '@/components/code-workspace/code-workspace-file-access'
import { getNestedWorktreeExcludePaths } from '@/components/file-actions/quick-open/quick-open-nested-worktrees'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'

export type PreviewWorkspace = {
  rootPath: string
  /** The host that owns the files; every read and search goes there. */
  context: CodeWorkspaceFileContext
  /** Worktrees inside this checkout: their copies of a file exist in no other workspace. */
  nestedWorktreePaths: readonly string[]
}

const NO_PATHS: readonly string[] = []

/** The project's own checkout when listed, else its first workspace; null until its host is known. */
export function usePreviewWorkspace(repoId: string): PreviewWorkspace | null {
  const id = useAppStore((state) => {
    const worktrees = selectWorktreesByRepo(state)[repoId] ?? []
    return (worktrees.find((worktree) => worktree.isMainWorktree) ?? worktrees[0])?.id ?? null
  })
  const rootPath = useAppStore((state) =>
    id ? getWorkspaceExcludeRoot(state.getKnownWorktreeById(id)) : null
  )
  // Re-run once a hydrating SSH owner resolves; until then no host can be asked.
  const connectionId = useAppStore((state) =>
    id && rootPath ? getConnectionIdForFileFromState(state, id, rootPath) : undefined
  )
  const targetKey = useAppStore((state) => {
    const target = id ? getRuntimeTargetForFileOwner(state, id, undefined) : null
    return target?.kind === 'environment' ? `environment:${target.environmentId}` : target?.kind
  })
  const nestedWorktreePaths = useAppStore(
    useShallow((state) =>
      id && rootPath
        ? getNestedWorktreeExcludePaths(id, rootPath, selectWorktreesByRepo(state)[repoId] ?? [])
        : NO_PATHS
    )
  )
  return useMemo(() => {
    const context =
      id && rootPath && connectionId !== undefined && targetKey
        ? resolveCodeWorkspaceFileContext(id, rootPath)
        : null
    return rootPath && context ? { rootPath, context, nestedWorktreePaths } : null
  }, [connectionId, id, nestedWorktreePaths, rootPath, targetKey])
}

type FoundFiles = { atRoot: string[]; searched: CodeWorkspaceFileSearch | null; searching: boolean }
const NOTHING_FOUND: FoundFiles = { atRoot: [], searched: null, searching: false }

/** Unbound: the files that could be bound. Bound: the bound file as this workspace reads it. */
export function useCodeWorkspacePreview(
  workspace: PreviewWorkspace | null,
  binding: string | null
): {
  choices: CodeWorkspaceFileSearch
  searching: boolean
  snapshot: CodeWorkspaceSnapshot | null
} {
  const [found, setFound] = useState(NOTHING_FOUND)
  const [snapshot, setSnapshot] = useState<CodeWorkspaceSnapshot | null>(null)
  useEffect(() => {
    setFound(workspace && !binding ? { ...NOTHING_FOUND, searching: true } : NOTHING_FOUND)
    setSnapshot(null)
    if (!workspace) {
      return
    }
    const context = workspace.context
    let cancelled = false
    if (binding) {
      void readCodeWorkspaceSnapshot(context, binding).then((next) => {
        if (!cancelled) {
          setSnapshot(next)
        }
      })
      return () => {
        cancelled = true
      }
    }
    // Root files show at once; the whole-workspace search can take seconds on a large or remote tree.
    void listCodeWorkspaceCandidates(context)
      .then((atRoot) => {
        if (!cancelled) {
          setFound((previous) => ({ ...previous, atRoot }))
        }
      })
      .catch(() => {})
    const requestToken = createBrowserUuid()
    const abort = new AbortController()
    void findCodeWorkspaceFiles(context, {
      excludePaths: workspace.nestedWorktreePaths,
      requestToken,
      signal: abort.signal
    }).then((searched) => {
      if (!cancelled) {
        setFound((previous) => ({ ...previous, searched, searching: false }))
      }
    })
    return () => {
      cancelled = true
      abort.abort()
      cancelRuntimeFileList(context, requestToken)
    }
  }, [binding, workspace])
  const choices = useMemo(() => listCodeWorkspaceChoices(found.atRoot, found.searched), [found])
  return { choices, searching: found.searching, snapshot }
}
