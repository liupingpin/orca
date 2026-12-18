import type { GitBranchChangeEntry } from '../../git/diff/git-diff-compare-types'
import type { GitStatusEntry } from '../../git/status/git-status-types'

export const REVIEW_IGNORE_FILE_NAME = '.reviewignore'

// Why: a huge change set would bloat the prompt; the agent can list the rest with git itself.
const MAX_LISTED_FILES = 200

function isSimpleGitRef(ref: string): boolean {
  return /^[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(ref)
}

function listFiles<T>(entries: readonly T[], describe: (entry: T) => string): string[] {
  const lines = entries.slice(0, MAX_LISTED_FILES).map((entry) => `- ${describe(entry)}`)
  if (entries.length > MAX_LISTED_FILES) {
    lines.push(`- …and ${entries.length - MAX_LISTED_FILES} more`)
  }
  return lines
}

export function buildReviewChangesPrompt({
  worktreePath,
  uncommittedEntries,
  branchEntries,
  compareBaseRef,
  reviewIgnoreActive,
  reviewIgnoredCount
}: {
  worktreePath: string | null
  /** Already filtered by `.reviewignore` when review view is on. */
  uncommittedEntries: readonly Pick<GitStatusEntry, 'path' | 'status' | 'area' | 'oldPath'>[]
  branchEntries: readonly Pick<GitBranchChangeEntry, 'path' | 'status' | 'oldPath'>[]
  compareBaseRef: string | null
  reviewIgnoreActive: boolean
  reviewIgnoredCount: number
}): string {
  const lines = [
    'Review the code changes in this git worktree and report problems before they are merged.'
  ]
  if (worktreePath) {
    lines.push(`Worktree: ${JSON.stringify(worktreePath)}`)
  }

  if (uncommittedEntries.length > 0) {
    lines.push(
      '',
      `Uncommitted changes to review (${uncommittedEntries.length}):`,
      ...listFiles(uncommittedEntries, (entry) => {
        const renamed = entry.oldPath ? ` (from ${JSON.stringify(entry.oldPath)})` : ''
        return `${JSON.stringify(entry.path)}${renamed} — ${entry.area}, ${entry.status}`
      }),
      'Read staged diffs with `git diff --cached -- <path>`, unstaged diffs with `git diff -- <path>`, and untracked files directly.'
    )
  }

  const baseRef = compareBaseRef && isSimpleGitRef(compareBaseRef) ? compareBaseRef : null
  if (branchEntries.length > 0 && baseRef) {
    lines.push(
      '',
      `Committed branch changes against ${baseRef} (${branchEntries.length}):`,
      ...listFiles(branchEntries, (entry) => `${JSON.stringify(entry.path)} — ${entry.status}`),
      `Read them with \`git diff ${baseRef}...HEAD -- <path>\`.`
    )
  }

  if (uncommittedEntries.length === 0 && (branchEntries.length === 0 || !baseRef)) {
    lines.push('', 'No changed files were listed; start with `git status` to find the changes.')
  }

  if (reviewIgnoreActive) {
    lines.push(
      '',
      `Files matched by ${REVIEW_IGNORE_FILE_NAME} (generated output, third-party code, binaries) are excluded${
        reviewIgnoredCount > 0 ? ` (${reviewIgnoredCount} skipped)` : ''
      }. Do not review their contents, but flag a generated file that changed without its source, or a source change whose generated output is missing.`
    )
  }

  lines.push(
    '',
    'Focus on:',
    '- Correctness bugs, regressions and unhandled edge cases',
    '- Security problems and data loss risks',
    '- Inconsistency with the surrounding code and the project conventions (AGENTS.md / CLAUDE.md if present)',
    '- Missing or outdated tests for changed behavior',
    '',
    'Report findings ordered by severity. For each, give file:line, the problem, why it matters, and a suggested fix. Say so plainly if you find nothing significant.',
    'Do not modify, stage or commit any files unless asked.'
  )
  return lines.join('\n')
}
