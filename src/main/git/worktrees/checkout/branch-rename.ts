import {
  isNoUpstreamError,
  stripCredentialsFromMessage
} from '../../../../shared/git/remotes/git-remote-error'
import {
  resolveEffectiveGitUpstream,
  type GitCommandRunner
} from '../../../../shared/git/remotes/git-effective-upstream'
import { isSafeGitRefName } from '../../../../shared/git/status/git-status-upstream-ref'
import { foldGitRefNameCase } from '../../refs/resolution/repo-branch-conflict'

export type GitExec = GitCommandRunner

export type BranchUpstreamProbe =
  | { outcome: 'has-upstream' }
  | { outcome: 'no-upstream' }
  | { outcome: 'probe-failed'; message: string }

/** Auto-renaming a branch with an effective upstream can strand its remote branch and open review. */
export async function probeBranchUpstream(exec: GitExec): Promise<BranchUpstreamProbe> {
  try {
    const upstream = await resolveEffectiveGitUpstream(exec)
    return { outcome: upstream !== null ? 'has-upstream' : 'no-upstream' }
  } catch (error) {
    if (isNoUpstreamError(error)) {
      return { outcome: 'no-upstream' }
    }
    // Probe failures prove neither presence nor absence; keep renaming retryable and scrub UI diagnostics.
    return {
      outcome: 'probe-failed',
      message: stripCredentialsFromMessage(error instanceof Error ? error.message : String(error))
    }
  }
}

/** Folded local branch refs, minus the branch being renamed away. Throws when the list is unverifiable. */
async function listFoldedLocalBranchRefs(exec: GitExec, ignoredRef: string): Promise<string[]> {
  const { stdout } = await exec(['for-each-ref', '--format=%(refname)', 'refs/heads/'])
  const folded: string[] = []
  for (const ref of stdout.split(/\r?\n/).filter(Boolean)) {
    if (!ref.startsWith('refs/heads/') || !isSafeGitRefName(ref)) {
      throw new Error('Cannot verify branch-name conflicts.')
    }
    if (ref !== ignoredRef) {
      folded.push(foldGitRefNameCase(ref))
    }
  }
  return folded
}

// Refs share a file/directory namespace, and case-folding filesystems also merge case/NFD aliases.
function conflictsWithLocalRef(candidate: string, foldedRefs: readonly string[]): boolean {
  const folded = foldGitRefNameCase(`refs/heads/${candidate}`)
  return foldedRefs.some(
    (existing) =>
      existing === folded || existing.startsWith(`${folded}/`) || folded.startsWith(`${existing}/`)
  )
}

/** Apply compute to suffixed leaves (-2, -3, …) until free in every repo, excluding currentBranch. */
export async function resolveUniqueBranchName(
  execs: readonly GitExec[],
  leaf: string,
  compute: (leaf: string) => string,
  currentBranch: string,
  maxAttempts = 100
): Promise<string | null> {
  const first = compute(leaf)
  if (first === currentBranch) {
    return first
  }
  // Full listing: an ancestor ref (`you`) blocks `you/fix`, which a prefix-narrowed pattern would miss.
  const ignoredRef = `refs/heads/${currentBranch}`
  const foldedRefs = (
    await Promise.all(execs.map((exec) => listFoldedLocalBranchRefs(exec, ignoredRef)))
  ).flat()
  const isAvailable = (candidate: string): boolean =>
    candidate === currentBranch || !conflictsWithLocalRef(candidate, foldedRefs)

  if (isAvailable(first)) {
    return first
  }
  for (let suffix = 2; suffix <= maxAttempts; suffix += 1) {
    const candidate = compute(`${leaf}-${suffix}`)
    if (isAvailable(candidate)) {
      return candidate
    }
  }
  return null
}

export async function renameCurrentBranch(exec: GitExec, newBranch: string): Promise<void> {
  await exec(['branch', '-m', '--', newBranch])
}
