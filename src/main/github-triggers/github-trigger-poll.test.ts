import { describe, expect, it } from 'vitest'
import { mentions, pollRepo, type GhApi } from './github-repo-poll'
import { githubEventMatches, githubRuleTargets, type GitHubRule } from './github-trigger-match'

const OWNER = { login: 'me', id: '1' }
const T0 = Date.parse('2026-12-16T10:00:00Z')
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString()
const user = (login: string, id: number) => ({ login, id })

function fakeApi(answers: Record<string, unknown>): GhApi {
  return async (path) => answers[path] ?? []
}

const rule = (fields: Partial<GitHubRule>): GitHubRule =>
  ({ id: 'r1', source: 'github', event: 'comment', ...fields }) as GitHubRule

describe('pollRepo', () => {
  it('fires nothing on the first check, then only what is new since', async () => {
    const pulls = [{ number: 7, head: { sha: 'a' }, requested_reviewers: [], user: user('x', 2) }]
    const first = await pollRepo(fakeApi({ 'repos/o/r/pulls': pulls }), 'o/r', OWNER, undefined, T0)
    expect(first.events).toEqual([])

    const later = T0 + 10 * 60_000
    const next = await pollRepo(
      fakeApi({
        'repos/o/r/pulls': [
          {
            number: 7,
            head: { sha: 'b' },
            requested_reviewers: [user('me', 1)],
            user: user('x', 2),
            updated_at: at(9)
          }
        ],
        'repos/o/r/issues/comments': [
          {
            id: 50,
            created_at: at(8),
            issue_url: 'https://api.github.com/repos/o/r/issues/7',
            user: user('x', 2),
            body: 'ping @me please'
          },
          {
            id: 51,
            created_at: at(-30),
            issue_url: 'https://api.github.com/repos/o/r/issues/7',
            user: user('x', 2),
            body: 'old'
          }
        ]
      }),
      'o/r',
      OWNER,
      first.cursor,
      later
    )
    expect(next.events.map((event) => [event.kind, event.number, event.key])).toEqual([
      ['comment', 7, 'o/r:comment:50'],
      ['mentioned', 7, 'o/r:mention:50'],
      ['pr_pushed', 7, 'o/r#7:push:b'],
      ['review_requested', 7, `o/r#7:review-requested:${later}`]
    ])
    expect(next.cursor).toMatchObject({ since: later, heads: { '7': 'b' }, requested: [7] })
  })
})

describe('mentions', () => {
  it('matches the login as a whole @mention only', () => {
    expect(mentions('cc @Me.', 'me')).toBe(true)
    expect(mentions('@meow', 'me')).toBe(false)
    expect(mentions('mail me@me.com', 'me')).toBe(false)
    expect(mentions('see org/@me', 'me')).toBe(false)
  })
})

describe('githubEventMatches', () => {
  const event = {
    kind: 'comment' as const,
    repo: 'o/r',
    number: 7,
    key: 'k',
    at: T0,
    actor: { login: 'x', id: '2' },
    text: 'Deploy is broken'
  }

  it('never starts a rule on the owner’s own event unless it takes them', () => {
    const own = { ...event, actor: { login: 'me', id: OWNER.id } }
    expect(githubEventMatches(rule({}), own, OWNER.id)).toBe(false)
    expect(githubEventMatches(rule({ from: [OWNER.id] }), own, OWNER.id)).toBe(false)
    const opened = { ...own, kind: 'pr_opened' as const }
    expect(
      githubEventMatches(rule({ event: 'pr_opened', fromOwner: true }), opened, OWNER.id)
    ).toBe(true)
  })

  it('keeps to from=, except=, subject= and text', () => {
    expect(githubEventMatches(rule({ from: ['3'] }), event, OWNER.id)).toBe(false)
    expect(githubEventMatches(rule({ exceptFrom: ['2'] }), event, OWNER.id)).toBe(false)
    expect(githubEventMatches(rule({ subject: 'o/r#8' }), event, OWNER.id)).toBe(false)
    expect(githubEventMatches(rule({ subject: 'O/R#7' }), event, OWNER.id)).toBe(true)
    expect(githubEventMatches(rule({ textContains: 'broken' }), event, OWNER.id)).toBe(true)
    expect(githubEventMatches(rule({ textContains: 'fixed' }), event, OWNER.id)).toBe(false)
  })
})

describe('githubRuleTargets', () => {
  it('listens only for enabled bots with repos, on in= or else every watched repo', () => {
    const bots = [
      { id: 'b1', github: { repos: ['O/R', 'o/s'] } },
      { id: 'b2', github: { removedInstallationIds: ['9'] } }
    ]
    const automation = (id: string, botId: string, on: GitHubRule[], enabled = true) => ({
      id,
      enabled,
      bot: { botId },
      on
    })
    const targets = githubRuleTargets(
      [
        automation('a1', 'b1', [rule({})]),
        automation('a2', 'b1', [rule({ in: ['o/s'] })]),
        automation('a3', 'b1', [rule({ event: 'workflow_finished' })]),
        automation('a4', 'b2', [rule({})]),
        automation('a5', 'b1', [rule({})], false)
      ] as never,
      bots as never
    )
    expect(targets.map(({ automationId, repos }) => [automationId, repos])).toEqual([
      ['a1', ['o/r', 'o/s']],
      ['a2', ['o/s']]
    ])
  })
})
