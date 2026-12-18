import { useEffect, useMemo, useState } from 'react'
import { readRuntimeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import { resolveRuntimePath } from '../../../../../../shared/file-access/cross-platform-path'
import {
  parseGitignoreStyleRules,
  type GitignoreStyleRule
} from '../../../../../../shared/source-control/review/gitignore-style-rules'
import { REVIEW_IGNORE_FILE_NAME } from '../../../../../../shared/source-control/review/source-control-review-prompt'

type ReviewIgnoreState = { worktreeKey: string; rules: GitignoreStyleRule[] | null }

/**
 * The worktree's root `.reviewignore` rules, or null when it has none. Read from the
 * repo's owner host so SSH and paired workspaces see their own file.
 */
export function useReviewIgnoreRules({
  enabled,
  target,
  worktreeId,
  worktreePath,
  connectionId,
  entries
}: {
  enabled: boolean
  target: RuntimeClientTarget | null
  worktreeId: string | null
  worktreePath: string | null
  connectionId: string | null | undefined
  entries: readonly GitStatusEntry[]
}): GitignoreStyleRule[] | null {
  // Why: re-read when git reports the file itself changing, not on every status poll.
  const fileSignature = useMemo(
    () =>
      entries
        .filter((entry) => entry.path === REVIEW_IGNORE_FILE_NAME)
        .map((entry) => `${entry.area}:${entry.status}:${entry.added ?? ''}:${entry.removed ?? ''}`)
        .join('|'),
    [entries]
  )
  const worktreeKey = JSON.stringify([worktreeId, worktreePath, connectionId ?? null])
  const [state, setState] = useState<ReviewIgnoreState | null>(null)

  useEffect(() => {
    if (!enabled || !target || !worktreeId || !worktreePath) {
      return
    }
    let cancelled = false
    readRuntimeFileContent({
      target,
      filePath: resolveRuntimePath(worktreePath, REVIEW_IGNORE_FILE_NAME),
      relativePath: REVIEW_IGNORE_FILE_NAME,
      worktreeId,
      ...(connectionId ? { connectionId } : {})
    })
      .then((file) => (file.isBinary ? null : parseGitignoreStyleRules(file.content)))
      // Why: a missing or unreadable file means nothing is hidden.
      .catch(() => null)
      .then((rules) => {
        if (!cancelled) {
          setState({ worktreeKey, rules })
        }
      })
    return () => {
      cancelled = true
    }
  }, [connectionId, enabled, fileSignature, target, worktreeId, worktreeKey, worktreePath])

  // Why: a stale worktree's rules must never filter the next worktree's rows.
  return enabled && state?.worktreeKey === worktreeKey ? state.rules : null
}
