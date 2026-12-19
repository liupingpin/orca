import type { AppState } from '../../types'
import { normalizeWorkspaceExcludedPaths } from '../../../../../shared/workspace/excluded-paths/workspace-excluded-paths'
import { getWorkspaceExcludeRoot, rebaseWorkspaceExcludedPaths } from './workspace-exclude-root'
import {
  getCodeWorkspaceContent,
  type CodeWorkspaceSelectorState
} from './code-workspace-selectors'

const EMPTY: readonly string[] = []

/**
 * Which surface asks. A bound `.code-workspace`'s `search.exclude` applies only
 * to search and Quick Open, as in VS Code; everything else applies to the file tree too.
 */
export type WorkspaceExcludeScope = 'files' | 'search'

// Optional: partial store states (tests, early boot) may not carry the lookup yet.
type ExcludedPathsState = Partial<Pick<AppState, 'getKnownWorktreeById' | 'settings'>> &
  CodeWorkspaceSelectorState

function getCodeWorkspaceEntries(
  state: ExcludedPathsState,
  worktreeId: string,
  scope: WorkspaceExcludeScope
): readonly string[] {
  const content = getCodeWorkspaceContent(state, worktreeId)
  if (!content) {
    return EMPTY
  }
  return scope === 'files'
    ? content.filesExclude
    : [...content.filesExclude, ...content.searchExclude]
}

/**
 * Everything the given workspace keeps out of its tree (`files`) or its searches
 * (`search`): its own entries, the global `filesExcludePatterns`, and a bound
 * `.code-workspace`'s rules.
 */
export function getWorkspaceExcludedPaths(
  state: ExcludedPathsState,
  worktreeId: string | null,
  scope: WorkspaceExcludeScope = 'files'
): readonly string[] {
  if (!worktreeId) {
    return EMPTY
  }
  const workspacePaths = state.getKnownWorktreeById?.(worktreeId)?.excludedPaths ?? EMPTY
  const globalPatterns = state.settings?.filesExcludePatterns ?? EMPTY
  const userEntries =
    globalPatterns.length === 0 || workspacePaths.length === 0
      ? // Each half is normalized where it is stored.
        workspacePaths.length === 0
        ? globalPatterns
        : workspacePaths
      : normalizeWorkspaceExcludedPaths([...workspacePaths, ...globalPatterns])
  const codeWorkspaceEntries = getCodeWorkspaceEntries(state, worktreeId, scope)
  // Validated when parsed, and may carry a root anchor normalization would strip: appended as is.
  return codeWorkspaceEntries.length === 0
    ? userEntries
    : [...new Set([...userEntries, ...codeWorkspaceEntries])]
}

/**
 * Stable JSON identity for effect and memo dependencies: the store hands back a
 * fresh `Worktree` on every unrelated update, so the array itself would re-key listings.
 */
export function getWorkspaceExcludedPathsKey(
  state: ExcludedPathsState,
  worktreeId: string | null,
  scope: WorkspaceExcludeScope = 'files'
): string {
  return JSON.stringify(getWorkspaceExcludedPaths(state, worktreeId, scope))
}

/** Search-scope entries re-rooted for a listing or search rooted at `rootPath`. */
export function getWorkspaceSearchExcludedPathsForRoot(
  state: ExcludedPathsState,
  worktreeId: string | null,
  rootPath: string | null
): readonly string[] {
  const entries = getWorkspaceExcludedPaths(state, worktreeId, 'search')
  if (!worktreeId || entries.length === 0) {
    return entries
  }
  const excludeRoot = getWorkspaceExcludeRoot(state.getKnownWorktreeById?.(worktreeId))
  return rebaseWorkspaceExcludedPaths(entries, excludeRoot, rootPath)
}

export function getWorkspaceSearchExcludedPathsKeyForRoot(
  state: ExcludedPathsState,
  worktreeId: string | null,
  rootPath: string | null
): string {
  return JSON.stringify(getWorkspaceSearchExcludedPathsForRoot(state, worktreeId, rootPath))
}

/** Reads a key back from `getWorkspaceExcludedPathsKey`; anything else reads as no exclusions. */
export function parseWorkspaceExcludedPathsKey(key: string): readonly string[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(key)
  } catch {
    return EMPTY
  }
  return Array.isArray(parsed) && parsed.every((entry) => typeof entry === 'string')
    ? parsed
    : EMPTY
}
