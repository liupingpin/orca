import type { AppState } from '../../types'

const EMPTY: readonly string[] = []

/**
 * Which surface asks. A bound `.code-workspace`'s `search.exclude` applies only
 * to search and Quick Open, as in VS Code; everything else applies to the file tree too.
 */
export type WorkspaceExcludeScope = 'files' | 'search'

type ExcludedPathsState = Pick<AppState, 'getKnownWorktreeById'>

/** Everything the given workspace keeps out of its tree (`files`) or its searches (`search`). */
export function getWorkspaceExcludedPaths(
  state: ExcludedPathsState,
  worktreeId: string | null,
  _scope: WorkspaceExcludeScope = 'files'
): readonly string[] {
  if (!worktreeId) {
    return EMPTY
  }
  return state.getKnownWorktreeById(worktreeId)?.excludedPaths ?? EMPTY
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
