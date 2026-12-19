import { getRelativePathInsideRoot } from '@/lib/path'
import { normalizeRelativePath } from '../../../../../shared/file-access/cross-platform-path'
import { splitGlobSegments } from '../../../../../shared/workspace/excluded-paths/workspace-exclude-glob-match'
import { isWorkspaceExcludePatternEntry } from '../../../../../shared/workspace/excluded-paths/workspace-excluded-paths'
import type { Worktree } from '../../../../../shared/worktree/types'

/**
 * The folder exclude entries are relative to: the file tree's root. A Task
 * Folder workspace's tree shows its task root, one level above the member
 * checkout at `path` that Quick Open lists.
 */
export function getWorkspaceExcludeRoot(
  worktree: Pick<Worktree, 'path' | 'taskFolderRoot'> | null | undefined
): string | null {
  return worktree?.taskFolderRoot ?? worktree?.path ?? null
}

/**
 * Entries relative to `excludeRoot`, re-expressed for a listing rooted at
 * `listingRoot`. Any-depth patterns carry over; anchored entries carry over
 * only when they sit under `listingRoot`.
 */
export function rebaseWorkspaceExcludedPaths(
  entries: readonly string[],
  excludeRoot: string | null,
  listingRoot: string | null
): readonly string[] {
  if (entries.length === 0 || !excludeRoot || !listingRoot || excludeRoot === listingRoot) {
    return entries
  }
  const relative = getRelativePathInsideRoot(listingRoot, excludeRoot)
  const prefix = relative === null ? null : normalizeRelativePath(relative).replace(/\/+$/, '')
  if (prefix === '') {
    return entries
  }
  const prefixSegments = prefix?.split('/') ?? []
  const rebased: string[] = []
  for (const entry of entries) {
    const pattern = isWorkspaceExcludePatternEntry(entry)
    const anchored = entry.startsWith('/')
    const body = anchored ? entry.slice(1) : entry
    const segments = pattern ? splitGlobSegments(body) : body.split('/')
    if (pattern && !anchored && (segments.length === 1 || segments[0] === '**')) {
      rebased.push(entry)
      continue
    }
    if (
      prefix === null ||
      segments.length <= prefixSegments.length ||
      prefixSegments.some((segment, index) => segments[index] !== segment)
    ) {
      continue
    }
    const rest = segments.slice(prefixSegments.length)
    // A one-segment pattern left over must stay anchored, or it would match at any depth.
    rebased.push(pattern && rest.length === 1 && rest[0] !== '**' ? `/${rest[0]}` : rest.join('/'))
  }
  return rebased
}
