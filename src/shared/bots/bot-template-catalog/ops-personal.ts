import type { BotTemplate } from '../bot-templates'
import { IN_FEISHU, USES_GH } from './setup-notes'

export const BOT_TEMPLATES_OPS: readonly BotTemplate[] = [
  {
    id: 'incident-notes',
    category: 'ops',
    name: 'Incident notes',
    line: 'Keeps an incident timeline from your Feishu group and drafts the write-up.',
    firstChat:
      'Add it to your incident’s Feishu group and mention it with each update. It keeps a timestamped timeline and drafts a blameless write-up when it’s over.',
    mascot: 'H2',
    watches: 'Updates people mention it with in the incident group',
    does: 'Keeps a timestamped timeline, then drafts a blameless write-up.',
    reports: 'In the incident group, during and after an incident',
    connectors: [],
    schedules: [],
    events: [],
    skills: ['incident-timeline'],
    needsSetup: IN_FEISHU,
    example: [
      '14:02 alert fired; 14:09 rollback started; 14:21 errors back to normal.',
      'Write-up draft ready.'
    ]
  }
]

export const BOT_TEMPLATES_PERSONAL: readonly BotTemplate[] = [
  {
    id: 'followup',
    category: 'personal',
    name: 'Replies you owe',
    line: 'Reminds you of replies you still owe.',
    firstChat:
      'Finds questions to you with no reply, and things you said you’d do, in GitHub issues and pull requests.',
    mascot: 'E1',
    watches: 'GitHub issues and pull requests that mention you',
    does: 'Finds questions to you with no reply, and things you said you’d do.',
    reports: 'Here, daily at 4 PM',
    connectors: [],
    schedules: [
      {
        id: 'daily-owed',
        when: 'Daily at 4 PM',
        what: 'What you still owe',
        rrule: '0 16 * * *',
        prompt:
          'Find questions to my owner with no reply, and things my owner said they’d do, in GitHub issues and pull requests that mention them (gh search issues --mentions=@me, gh search prs --mentions=@me). Oldest first, with links.'
      }
    ],
    events: [],
    skills: [],
    needsSetup: USES_GH,
    example: [
      'You told a teammate “I’ll check tomorrow” on #4108, 2 days ago.',
      '#881 has a question for you from yesterday.'
    ]
  },
  {
    id: 'standup',
    category: 'personal',
    name: 'Daily standup notes',
    line: 'What you and your agents did yesterday, and what’s next.',
    firstChat:
      'Writes yesterday’s notes from your workspaces, merged pull requests and closed issues. You copy them where your team reads them.',
    mascot: 'O1',
    watches: 'Your workspaces, pull requests and issues',
    does: 'Writes yesterday’s notes and today’s plan.',
    reports: 'Here, weekdays at 9 AM',
    connectors: [],
    schedules: [
      {
        id: 'daily-notes',
        when: 'Weekdays at 9 AM',
        what: 'Standup notes',
        rrule: '0 9 * * 1-5',
        prompt:
          'Write my owner’s standup notes with the status-brief skill: what they and their agents did yesterday (workspaces, merged pull requests, closed issues) and what is next.'
      }
    ],
    events: [],
    skills: ['status-brief'],
    needsSetup: USES_GH,
    example: [
      'Yesterday: merged #4121, relay retry. Agents finished 2 workspaces.',
      'Today: #702, review #4130.'
    ]
  }
]
