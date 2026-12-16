import type { BotTemplate } from '../bot-templates'
import { IN_FEISHU, USES_GH } from './setup-notes'

export const BOT_TEMPLATES_PLANNING: readonly BotTemplate[] = [
  {
    id: 'briefing',
    category: 'planning',
    name: 'Project briefing',
    line: 'A weekly brief on the projects you pick.',
    firstChat:
      'Writes what changed, what’s blocked and what needs a decision for the projects you pick.',
    mascot: 'G1',
    watches: 'GitHub repos and milestones you pick',
    does: 'Writes what changed, what’s blocked and what needs a decision.',
    reports: 'Here, Fridays at 3 PM',
    connectors: [],
    schedules: [
      {
        id: 'weekly-brief',
        when: 'Fridays at 3 PM',
        what: 'The brief',
        rrule: '0 15 * * 5',
        prompt:
          'Write this week’s brief on the projects my owner picked with the status-brief skill: changed, blocked, needs a decision.'
      }
    ],
    events: [],
    skills: ['status-brief'],
    needsSetup: USES_GH,
    example: [
      'Mobile v2: 6 issues closed, 2 waiting on design.',
      'Needs a decision: #902, push permission copy.'
    ]
  },
  {
    id: 'docs-upkeep',
    category: 'planning',
    name: 'Docs upkeep',
    line: 'Flags docs that no longer match merged code.',
    firstChat:
      'Reads last week’s merged pull requests and lists docs pages that now say something wrong.',
    mascot: 'L2',
    watches: 'Merged pull requests and the docs in the repos you pick',
    does: 'Lists docs pages that no longer match what merged, with the line that is now wrong.',
    reports: 'Here, Wednesdays at 10 AM',
    connectors: [],
    schedules: [
      {
        id: 'weekly-docs',
        when: 'Wednesdays at 10 AM',
        what: 'Docs to update',
        rrule: '0 10 * * 3',
        prompt:
          'Read last week’s merged pull requests in the repos my owner picked and list docs pages that now say something wrong, with the page, the line and what changed.'
      }
    ],
    events: [],
    skills: [],
    needsSetup: USES_GH,
    example: [
      'docs/remote.md still says SSH needs a restart; #4108 removed that.',
      '1 more page mentions the old setting name.'
    ]
  },
  {
    id: 'spec-drafts',
    category: 'planning',
    name: 'Spec drafting',
    line: 'Turns a discussion into a short spec you can share.',
    firstChat:
      'Mention it in a Feishu thread, or paste notes here. It drafts a one-page spec and asks about anything left open.',
    mascot: 'T1',
    watches: 'Feishu threads it’s mentioned in, and notes you hand it',
    does: 'Drafts a one-page spec: problem, decision, scope, open questions.',
    reports: 'Where you ask',
    connectors: [],
    schedules: [],
    events: [],
    skills: ['spec-format'],
    needsSetup: IN_FEISHU,
    example: [
      'Draft: “Bot sharing v2”. 3 decisions, 2 open questions.',
      'Attached as a Markdown file.'
    ]
  },
  {
    id: 'backlog-cleanup',
    category: 'planning',
    name: 'Backlog cleanup',
    line: 'Finds stale, duplicate and unowned issues.',
    firstChat:
      'Lists issues untouched for 60 days, likely duplicates and issues with no assignee, in a repo you pick.',
    mascot: 'P3',
    watches: 'GitHub issues in the repos you pick',
    does: 'Lists stale issues, likely duplicates and issues with no assignee.',
    reports: 'Here, on the 1st of each month',
    connectors: [],
    schedules: [
      {
        id: 'monthly-list',
        when: '1st of each month at 9 AM',
        what: 'Cleanup list',
        rrule: '0 9 1 * *',
        prompt:
          'List the GitHub issues in the repos my owner picked that are untouched for 60 days, likely duplicates (using the issue-triage skill) and issues with no assignee. Change nothing until my owner says so.'
      }
    ],
    events: [],
    skills: ['issue-triage'],
    needsSetup: USES_GH,
    example: ['14 issues untouched since August.', '#511 and #688 look like the same bug.']
  }
]
