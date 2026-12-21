import { useEffect } from 'react'
import { getConnectionIdForFileFromState } from '@/lib/workspace/ownership/connection-owner-resolution'
import { ORCA_WORKTREE_FILE_CHANGE_EVENT } from '@/runtime/files/watching/worktree-file-change-event'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getCodeWorkspaceBinding } from '@/store/workspaces/excluded-paths/code-workspace-selectors'
import { getWorkspaceExcludeRoot } from '@/store/workspaces/excluded-paths/workspace-exclude-root'
import {
  normalizeRuntimePathForComparison,
  relativePathInsideRoot
} from '../../../../shared/file-access/cross-platform-path'
import type { FsChangedPayload } from '../../../../shared/file-watch/filesystem-change-event'
import { getCodeWorkspaceFilePath } from '../../../../shared/workspace/code-workspace/code-workspace-file'
import {
  readCodeWorkspaceSnapshot,
  resolveCodeWorkspaceFileContext
} from './code-workspace-file-access'

/** Saves arrive as bursts of events; one read after they settle is enough. */
const REREAD_DELAY_MS = 250

function touchesFile(payload: FsChangedPayload, filePath: string): boolean {
  const target = normalizeRuntimePathForComparison(filePath)
  return payload.events.some((event) => {
    if (event.kind === 'overflow') {
      return true
    }
    return [event.absolutePath, event.oldAbsolutePath].some(
      (path) =>
        path !== undefined &&
        (normalizeRuntimePathForComparison(path) === target ||
          // A renamed or deleted parent moves the file without an event of its own.
          (event.isDirectory === true && relativePathInsideRoot(path, filePath) !== null))
    )
  })
}

/**
 * Keeps the active workspace's copy of its bound file read. It is re-read on
 * activation, when the window regains focus, and on change events the app's
 * own workspace watch already broadcasts; no extra watcher is installed.
 */
function watchCodeWorkspaceFile(worktreeId: string, rootPath: string, binding: string): () => void {
  const context = resolveCodeWorkspaceFileContext(worktreeId, rootPath)
  if (!context) {
    return () => {}
  }
  const filePath = getCodeWorkspaceFilePath(rootPath, binding)
  let disposed = false
  let generation = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  const read = (): void => {
    const current = ++generation
    void readCodeWorkspaceSnapshot(context, binding).then((snapshot) => {
      if (disposed || current !== generation) {
        return
      }
      const store = useAppStore.getState()
      const previous = store.codeWorkspaceByWorktreeId[worktreeId]
      // A host blip or a file held open mid-save is not the rules going away; keep the last good read.
      if (snapshot.status === 'unreadable' && previous?.binding === binding && previous.content) {
        return
      }
      store.setCodeWorkspaceSnapshot(worktreeId, snapshot)
    })
  }
  const scheduleRead = (): void => {
    if (timer !== null) {
      clearTimeout(timer)
    }
    timer = setTimeout(() => {
      timer = null
      read()
    }, REREAD_DELAY_MS)
  }
  const onFileChange = (event: WindowEventMap[typeof ORCA_WORKTREE_FILE_CHANGE_EVENT]): void => {
    if (!disposed && touchesFile(event.detail.payload, filePath)) {
      scheduleRead()
    }
  }
  read()
  window.addEventListener(ORCA_WORKTREE_FILE_CHANGE_EVENT, onFileChange)
  window.addEventListener('focus', scheduleRead)
  return () => {
    disposed = true
    if (timer !== null) {
      clearTimeout(timer)
    }
    window.removeEventListener(ORCA_WORKTREE_FILE_CHANGE_EVENT, onFileChange)
    window.removeEventListener('focus', scheduleRead)
  }
}

export function useCodeWorkspaceSync(): void {
  const worktreeId = useAppStoreKey('activeWorktreeId')
  const rootPath = useAppStore((s) =>
    s.activeWorktreeId ? getWorkspaceExcludeRoot(s.getKnownWorktreeById(s.activeWorktreeId)) : null
  )
  const binding = useAppStore((s) => getCodeWorkspaceBinding(s, s.activeWorktreeId))
  // Re-run once a hydrating SSH owner resolves; until then no host can be asked.
  const connectionId = useAppStore((s) =>
    s.activeWorktreeId && rootPath
      ? getConnectionIdForFileFromState(s, s.activeWorktreeId, rootPath)
      : undefined
  )
  useEffect(() => {
    if (!worktreeId || !rootPath || !binding || connectionId === undefined) {
      return
    }
    return watchCodeWorkspaceFile(worktreeId, rootPath, binding)
  }, [binding, connectionId, worktreeId, rootPath])
}
