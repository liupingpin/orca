// Which bots' GitHub rules listen on which repos, and the run event a polled GitHub event starts.
// Pure, so the checker's matching can be tested without gh.
import {
  isConnectorTrigger,
  MAX_AUTOMATION_EVENT_TEXT_LENGTH,
  takesOwnEvents,
  type AutomationConnectorEventTrigger,
  type AutomationEventTrigger,
  type AutomationRunEvent
} from '../../shared/automation-event-triggers'
import type { Automation } from '../../shared/automations/automation-definition'
import type { Bot } from '../../shared/bot-types'

export type GitHubRule = Extract<AutomationConnectorEventTrigger, { source: 'github' }>

/** What this computer's gh can see by polling; the rest needs Orca Cloud's GitHub App. */
export const LOCAL_GITHUB_EVENTS = [
  'issue_opened',
  'pr_opened',
  'pr_pushed',
  'pr_merged',
  'comment',
  'review_comment',
  'review',
  'mentioned',
  'review_requested',
  'assigned',
  'ci_failed'
] as const satisfies readonly GitHubRule['event'][]
export type LocalGitHubEventKind = (typeof LOCAL_GITHUB_EVENTS)[number]

const REPO = /^[\w.-]+\/[\w.-]+$/
const SUBJECT = /^([\w.-]+\/[\w.-]+)#(\d+)$/

export const repoKey = (repo: string) => repo.trim().toLowerCase()

/** The repos the bot's GitHub connector watches; none when it has no connector here. */
export function botGitHubRepos(bot: Pick<Bot, 'github'>): string[] {
  return [...new Set((bot.github?.repos ?? []).filter((repo) => REPO.test(repo)).map(repoKey))]
}

export type GitHubRuleTarget = {
  automationId: string
  botId: string
  rule: GitHubRule
  repos: string[]
}

export function isLocalGitHubRule(rule: AutomationEventTrigger): rule is GitHubRule {
  return (
    isConnectorTrigger(rule) &&
    rule.source === 'github' &&
    LOCAL_GITHUB_EVENTS.some((event) => event === rule.event)
  )
}

/**
 * The enabled bot automations' GitHub rules, for bots with a GitHub connector here. A rule's in= or
 * subject= narrows where it listens; with neither it listens on every repo the connector watches.
 */
export function githubRuleTargets(
  automations: readonly Pick<Automation, 'id' | 'enabled' | 'bot' | 'on'>[],
  bots: readonly Pick<Bot, 'id' | 'github'>[]
): GitHubRuleTarget[] {
  return automations.flatMap((automation) => {
    const bot = bots.find((entry) => entry.id === automation.bot?.botId)
    const watched = bot ? botGitHubRepos(bot) : []
    if (!automation.enabled || !bot || watched.length === 0) {
      return []
    }
    return (automation.on ?? []).flatMap((rule): GitHubRuleTarget[] => {
      if (!isLocalGitHubRule(rule)) {
        return []
      }
      const subjectRepo = rule.subject ? SUBJECT.exec(rule.subject)?.[1] : undefined
      const named = subjectRepo ? [subjectRepo] : (rule.in ?? []).filter((repo) => REPO.test(repo))
      const repos = named.length > 0 ? [...new Set(named.map(repoKey))] : watched
      return [{ automationId: automation.id, botId: bot.id, rule, repos }]
    })
  })
}

/** One thing that happened in a repo, as the poll read it. */
export type GitHubPolledEvent = {
  kind: LocalGitHubEventKind
  repo: string
  /** The issue or pull request it is on; null for a run with no pull request. */
  number: number | null
  /** One run per key, whichever rule it matched. */
  key: string
  /** Epoch ms. */
  at: number
  /** Who did it; absent where GitHub doesn't say (a merge, an assignment, a push). */
  actor?: { login: string; id: string }
  url?: string
  title?: string
  text?: string
}

/** The bot works as its owner on GitHub: their own events start a rule only where it takes them. */
export function githubEventMatches(
  rule: GitHubRule,
  event: GitHubPolledEvent,
  ownerId: string
): boolean {
  if (rule.event !== event.kind) {
    return false
  }
  if (rule.subject && rule.subject.toLowerCase() !== `${event.repo}#${event.number}`) {
    return false
  }
  const actorId = event.actor?.id
  const fromOwner = actorId !== undefined && actorId === ownerId
  if (fromOwner && !(takesOwnEvents(rule) && rule.fromOwner === true)) {
    return false
  }
  if (actorId !== undefined && rule.exceptFrom?.includes(actorId)) {
    return false
  }
  if (rule.from?.length || rule.fromOwner) {
    const named = actorId !== undefined && (rule.from?.includes(actorId) ?? false)
    if (!named && !(rule.fromOwner === true && fromOwner)) {
      return false
    }
  }
  if (rule.textContains) {
    const haystack = `${event.title ?? ''}\n${event.text ?? ''}`.toLowerCase()
    if (!haystack.includes(rule.textContains.toLowerCase())) {
      return false
    }
  }
  return true
}

export function githubRunEvent(
  rule: GitHubRule,
  event: GitHubPolledEvent,
  ownerId: string
): AutomationRunEvent {
  const text = [event.title, event.text].filter(Boolean).join('\n\n')
  return {
    triggerId: rule.id,
    source: 'github',
    event: rule.event,
    key: event.key,
    ...(event.number !== null ? { subject: `${event.repo}#${event.number}` } : {}),
    occurredAt: event.at,
    ...(event.actor
      ? {
          actor: event.actor.login,
          actorId: event.actor.id,
          ...(event.actor.id === ownerId ? { fromOwner: true as const } : {})
        }
      : {}),
    place: event.number !== null ? `${event.repo}#${event.number}` : event.repo,
    ...(event.url ? { url: event.url } : {}),
    // What people wrote, quoted as theirs.
    ...(text ? { text: text.slice(0, MAX_AUTOMATION_EVENT_TEXT_LENGTH) } : {})
  }
}
