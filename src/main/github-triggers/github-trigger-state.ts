// Where each watched repo's checks left off. No secrets. It sits beside this runtime's own data, so
// another Orca on this machine (orca serve, a dev build) keeps its own.
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { writeFileAtomically } from '../filesystem/atomic-file-publication'
import { getDataFile } from '../persistence/loading-store/user-data-path'

const StateSchema = lazyZodSchema(() =>
  z.object({
    repos: z
      .record(
        z.string(),
        z.object({
          since: z.number(),
          heads: z.record(z.string(), z.string()).default({}),
          requested: z.array(z.number()).default([]),
          assigned: z.array(z.number()).default([]),
          runs: z.array(z.string()).default([])
        })
      )
      .default({})
  })
)

export type GitHubTriggerState = z.infer<typeof StateSchema>

export const githubTriggerStatePath = () =>
  join(dirname(getDataFile()), 'orca-github-triggers.json')

export function readGitHubTriggerState(path = githubTriggerStatePath()): GitHubTriggerState {
  try {
    const parsed = StateSchema.safeParse(JSON.parse(readFileSync(path, 'utf-8')))
    if (parsed.success) {
      return parsed.data
    }
  } catch {
    // Nothing saved yet, or unreadable: start from now.
  }
  return { repos: {} }
}

export function writeGitHubTriggerState(
  state: GitHubTriggerState,
  path = githubTriggerStatePath()
): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileAtomically(path, `${JSON.stringify(state)}\n`)
}
