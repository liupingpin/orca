// Bots' GitHub rules, checked on the automation tick with this computer's gh: each watched repo's new
// events since its last check start the runs whose rules take them. The bot works as its owner here.
import type { AutomationRunEvent } from '../../shared/automation-event-triggers'
import type { Automation } from '../../shared/automations/automation-definition'
import type { Bot } from '../../shared/bot-types'
import { pollRepo, type GhApi, type GitHubOwner, type GitHubRepoCursor } from './github-repo-poll'
import { githubEventMatches, githubRuleTargets, githubRunEvent } from './github-trigger-match'
import type { GitHubTriggerState } from './github-trigger-state'

const ERROR_BACKOFF_MS = 2 * 60_000
const MAX_BACKOFF_MS = 30 * 60_000
const OWNER_FRESH_MS = 60 * 60_000

export type GitHubTriggerDeps = {
  automations(): readonly Pick<Automation, 'id' | 'enabled' | 'bot' | 'on'>[]
  bots(): readonly Pick<Bot, 'id' | 'github'>[]
  api: GhApi
  runForEvent(automationId: string, event: AutomationRunEvent): Promise<unknown>
  readState(): GitHubTriggerState
  writeState(state: GitHubTriggerState): void
  now(): number
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class GitHubTriggerChecker {
  private checking = false
  private stopped = false
  private owner: { value: GitHubOwner; at: number } | null = null
  private readonly backoff = new Map<string, { until: number; failures: number }>()

  constructor(private readonly deps: GitHubTriggerDeps) {}

  /** One check of every repo an enabled rule listens on, unless the last is still running. */
  async tick(): Promise<void> {
    if (this.checking || this.stopped) {
      return
    }
    this.checking = true
    try {
      await this.check()
    } catch (error) {
      console.warn('[github-triggers] check failed', messageOf(error))
    } finally {
      this.checking = false
    }
  }

  private async ownerOf(now: number): Promise<GitHubOwner> {
    if (this.owner && now - this.owner.at < OWNER_FRESH_MS) {
      return this.owner.value
    }
    const user = (await this.deps.api('user')) as { login?: unknown; id?: unknown }
    if (typeof user.login !== 'string' || typeof user.id !== 'number') {
      throw new Error('gh did not say who it is signed in as')
    }
    const value = { login: user.login, id: String(user.id) }
    this.owner = { value, at: now }
    return value
  }

  private async check(): Promise<void> {
    const targets = githubRuleTargets(this.deps.automations(), this.deps.bots())
    const before = this.deps.readState()
    const repos = [...new Set(targets.flatMap((target) => target.repos))]
    // A repo no rule listens on is dropped, so listening again starts from then, not from the gap.
    const cursors: Record<string, GitHubRepoCursor> = Object.fromEntries(
      repos.flatMap((repo) => (before.repos[repo] ? [[repo, before.repos[repo]]] : []))
    )
    if (repos.length > 0) {
      const now = this.deps.now()
      const owner = await this.ownerOf(now)
      for (const repo of repos) {
        const paused = this.backoff.get(repo)
        if (this.stopped || (paused && now < paused.until)) {
          continue
        }
        try {
          const polled = await pollRepo(this.deps.api, repo, owner, cursors[repo], now)
          let handedOn = true
          for (const event of polled.events) {
            for (const target of targets) {
              if (target.repos.includes(repo) && githubEventMatches(target.rule, event, owner.id)) {
                handedOn =
                  (await this.fire(
                    target.automationId,
                    githubRunEvent(target.rule, event, owner.id)
                  )) && handedOn
              }
            }
          }
          // Moves only once every run was handed on; a repeat is dropped by its key.
          if (handedOn) {
            cursors[repo] = polled.cursor
          }
          this.backoff.delete(repo)
        } catch (error) {
          const failures = (paused?.failures ?? 0) + 1
          this.backoff.set(repo, {
            failures,
            until: now + Math.min(ERROR_BACKOFF_MS * 2 ** (failures - 1), MAX_BACKOFF_MS)
          })
          console.warn(`[github-triggers] ${repo} check failed; backing off`, messageOf(error))
        }
      }
    }
    if (JSON.stringify(cursors) !== JSON.stringify(before.repos)) {
      this.deps.writeState({ repos: cursors })
    }
  }

  private async fire(automationId: string, event: AutomationRunEvent): Promise<boolean> {
    try {
      await this.deps.runForEvent(automationId, event)
      return true
    } catch (error) {
      console.warn('[github-triggers] could not start an automation run', messageOf(error))
      return false
    }
  }

  stop(): void {
    this.stopped = true
  }
}
