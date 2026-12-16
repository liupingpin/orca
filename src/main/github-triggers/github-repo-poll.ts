// One repo's new GitHub events since its last check, read with the owner's gh. GitHub's REST lists
// say what changed, not what happened, so pushes, review requests and assignments are told by
// comparing with what the last check saw. A first check only records where things stand.
import type { GitHubPolledEvent } from './github-trigger-match'

/** A GET of the REST API as this computer's gh; parsed JSON. */
export type GhApi = (path: string, query?: Record<string, string>) => Promise<unknown>

export type GitHubOwner = { login: string; id: string }

export type GitHubRepoCursor = {
  /** Epoch ms of the last check. */
  since: number
  /** Open pull request number to its head commit. */
  heads: Record<string, string>
  /** Open pull requests waiting on the owner's review. */
  requested: number[]
  /** Open issues and pull requests assigned to the owner. */
  assigned: number[]
  /** Failed workflow runs already heard, newest kept. */
  runs: string[]
}

// Lists are read by update time, which GitHub and this computer may tell a little apart; a repeat is
// one run, since runs are keyed by the event.
const OVERLAP_MS = 5 * 60_000
const MAX_REVIEW_READS = 10
const MAX_SEEN_RUNS = 200

type Json = Record<string, unknown>
const record = (value: unknown): Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {}
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.map(record) : [])
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined
const time = (value: unknown): number => {
  const parsed = typeof value === 'string' ? Date.parse(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : 0
}
const numberOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) ? value : null

function actorOf(user: unknown): GitHubPolledEvent['actor'] {
  const login = text(record(user).login)
  const id = record(user).id
  return login && typeof id === 'number' ? { login, id: String(id) } : undefined
}

/** The issue or pull request a comment's API link ends with. */
const numberFromUrl = (url: unknown): number | null => {
  const match = /\/(\d+)$/.exec(text(url) ?? '')
  return match ? Number(match[1]) : null
}

const noneOn =
  (status: RegExp) =>
  (error: unknown): Json[] | Promise<never> =>
    status.test(String(error)) ? [] : Promise.reject(error)

export function mentions(body: string | undefined, login: string): boolean {
  if (!body) {
    return false
  }
  const escaped = login.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')
  return new RegExp(`(^|[^\\w/-])@${escaped}(?![\\w-])`, 'i').test(body)
}

export async function pollRepo(
  api: GhApi,
  repo: string,
  owner: GitHubOwner,
  cursor: GitHubRepoCursor | undefined,
  now: number
): Promise<{ events: GitHubPolledEvent[]; cursor: GitHubRepoCursor }> {
  const [pulls, assignedItems, failedRuns] = await Promise.all([
    api(`repos/${repo}/pulls`, {
      state: 'open',
      sort: 'updated',
      direction: 'desc',
      per_page: '50'
    }).then(list),
    // 422: the owner can't be assigned in this repo, so nothing is theirs.
    api(`repos/${repo}/issues`, { assignee: owner.login, state: 'open', per_page: '100' }).then(
      list,
      noneOn(/HTTP 422/)
    ),
    // 404: a repo without Actions has no runs to hear.
    api(`repos/${repo}/actions/runs`, { status: 'failure', per_page: '20' }).then(
      (answer) => list(record(answer).workflow_runs),
      noneOn(/HTTP 404/)
    )
  ])
  const heads = Object.fromEntries(
    pulls.flatMap((pull) => {
      const sha = text(record(pull.head).sha)
      const number = numberOf(pull.number)
      return sha && number !== null ? [[String(number), sha]] : []
    })
  )
  const requested = pulls.flatMap((pull) =>
    list(pull.requested_reviewers).some(
      (user) => text(user.login)?.toLowerCase() === owner.login.toLowerCase()
    )
      ? [numberOf(pull.number) ?? 0]
      : []
  )
  const assigned = assignedItems.flatMap((item) => numberOf(item.number) ?? [])
  const runIds = failedRuns.map((run) => `${String(run.id)}:${String(run.run_attempt ?? 1)}`)
  const next: GitHubRepoCursor = {
    since: now,
    heads,
    requested,
    assigned,
    runs: [...new Set([...runIds, ...(cursor?.runs ?? [])])].slice(0, MAX_SEEN_RUNS)
  }
  if (!cursor) {
    return { events: [], cursor: next }
  }
  const cutoff = cursor.since - OVERLAP_MS
  const after = new Date(cutoff).toISOString()
  const events: GitHubPolledEvent[] = []
  const item = (number: number | null, fields: Json) => ({
    repo,
    number,
    title: text(fields.title),
    url: text(fields.html_url)
  })

  for (const pull of pulls) {
    const number = numberOf(pull.number)
    const sha = heads[String(number)]
    const before = cursor.heads[String(number)]
    if (number !== null && sha && before && before !== sha) {
      events.push({
        ...item(number, pull),
        kind: 'pr_pushed',
        key: `${repo}#${number}:push:${sha}`,
        at: time(pull.updated_at) || now
      })
    }
    if (number !== null && requested.includes(number) && !cursor.requested.includes(number)) {
      events.push({
        ...item(number, pull),
        kind: 'review_requested',
        key: `${repo}#${number}:review-requested:${now}`,
        at: now,
        actor: actorOf(pull.user)
      })
    }
  }
  for (const issue of assignedItems) {
    const number = numberOf(issue.number)
    if (number !== null && !cursor.assigned.includes(number)) {
      events.push({
        ...item(number, issue),
        kind: 'assigned',
        key: `${repo}#${number}:assigned:${now}`,
        at: now
      })
    }
  }
  for (const run of failedRuns) {
    const id = `${String(run.id)}:${String(run.run_attempt ?? 1)}`
    if (cursor.runs.includes(id) || time(run.updated_at) <= cutoff) {
      continue
    }
    const pr = list(run.pull_requests)[0]
    events.push({
      repo,
      number: pr ? numberOf(pr.number) : null,
      kind: 'ci_failed',
      key: `${repo}:run:${id}`,
      at: time(run.updated_at) || now,
      actor: actorOf(run.triggering_actor),
      url: text(run.html_url),
      title: `${text(run.name) ?? 'A workflow'} failed`,
      text: `Branch ${text(run.head_branch) ?? '?'}, commit ${(text(run.head_sha) ?? '').slice(0, 7)}`
    })
  }

  const since = { sort: 'updated', direction: 'desc', since: after, per_page: '100' }
  const [changed, comments, reviewComments] = await Promise.all([
    api(`repos/${repo}/issues`, { ...since, state: 'all' }).then(list),
    api(`repos/${repo}/issues/comments`, since).then(list),
    api(`repos/${repo}/pulls/comments`, since).then(list)
  ])
  const reviewed: number[] = []
  for (const issue of changed) {
    const number = numberOf(issue.number)
    if (number === null) {
      continue
    }
    const pullFields = issue.pull_request === undefined ? null : record(issue.pull_request)
    if (time(issue.created_at) > cutoff) {
      events.push({
        ...item(number, issue),
        kind: pullFields ? 'pr_opened' : 'issue_opened',
        key: `${repo}#${number}:opened`,
        at: time(issue.created_at),
        actor: actorOf(issue.user),
        text: text(issue.body)
      })
    }
    if (pullFields && time(pullFields.merged_at) > cutoff) {
      events.push({
        ...item(number, issue),
        kind: 'pr_merged',
        key: `${repo}#${number}:merged`,
        at: time(pullFields.merged_at)
      })
    }
    if (pullFields && time(issue.updated_at) > cutoff && reviewed.length < MAX_REVIEW_READS) {
      reviewed.push(number)
    }
  }
  const commentEvents = (
    entries: Json[],
    kind: 'comment' | 'review_comment',
    numberField: 'issue_url' | 'pull_request_url'
  ) => {
    for (const comment of entries) {
      if (time(comment.created_at) <= cutoff) {
        continue
      }
      const number = numberFromUrl(comment[numberField])
      const actor = actorOf(comment.user)
      const body = text(comment.body)
      const base = {
        repo,
        number,
        at: time(comment.created_at),
        actor,
        url: text(comment.html_url),
        text: body
      }
      events.push({ ...base, kind, key: `${repo}:${kind}:${String(comment.id)}` })
      if (actor?.id !== owner.id && mentions(body, owner.login)) {
        events.push({ ...base, kind: 'mentioned', key: `${repo}:mention:${String(comment.id)}` })
      }
    }
  }
  commentEvents(comments, 'comment', 'issue_url')
  commentEvents(reviewComments, 'review_comment', 'pull_request_url')
  const reviews = await Promise.all(
    reviewed.map((number) =>
      api(`repos/${repo}/pulls/${number}/reviews`, { per_page: '100' }).then((answer) =>
        list(answer).map((review) => ({ number, review }))
      )
    )
  )
  for (const { number, review } of reviews.flat()) {
    if (review.state === 'PENDING' || time(review.submitted_at) <= cutoff) {
      continue
    }
    events.push({
      repo,
      number,
      kind: 'review',
      key: `${repo}:review:${String(review.id)}`,
      at: time(review.submitted_at),
      actor: actorOf(review.user),
      url: text(review.html_url),
      title: `Review: ${String(review.state).toLowerCase().replace(/_/g, ' ')}`,
      text: text(review.body)
    })
  }
  return { events: events.sort((a, b) => a.at - b.at), cursor: next }
}
