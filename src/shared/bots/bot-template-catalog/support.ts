import type { BotTemplate } from '../bot-templates'
import { GITHUB_EVENTS, IN_FEISHU_USES_GH } from './setup-notes'

export const BOT_TEMPLATES_SUPPORT: readonly BotTemplate[] = [
  {
    id: 'support',
    category: 'support',
    name: 'Support triage',
    line: 'Answers questions in your Feishu group and lists the ones that need you.',
    firstChat:
      'Add it to your Feishu support group. When someone mentions it with a question, it answers what it can and keeps a list of the ones that need you, noting which already have a GitHub issue.',
    mascot: 'A1',
    watches: 'Questions people mention it with in Feishu',
    does: 'Answers what it can, lists what needs you, and notes which already have a GitHub issue.',
    reports: 'Here, every 2 hours on weekdays',
    connectors: [],
    schedules: [
      {
        id: 'unanswered',
        when: 'Weekdays, every 2 hours from 9 AM to 5 PM',
        what: 'Questions that need you',
        rrule: '0 9-17/2 * * 1-5',
        prompt:
          'From my notes, list the questions people asked me in Feishu since the last list that I couldn’t answer, oldest first, with who asked. Note which already have a GitHub issue (gh search issues).'
      }
    ],
    events: [],
    skills: ['issue-triage'],
    needsSetup: IN_FEISHU_USES_GH,
    example: [
      '3 questions since 11 AM need you. Oldest: SSH remote keeps disconnecting, 2 hours.',
      '“Can I export a bot?” already has #212.'
    ]
  },
  {
    id: 'feedback',
    category: 'support',
    name: 'Feedback digest',
    line: 'Turns feedback into a weekly list of themes.',
    firstChat:
      'Mention it with feedback in your Feishu groups, or forward feedback to it. It keeps each piece and groups the week’s into themes, with counts and quotes.',
    mascot: 'F1',
    watches: 'Feedback people mention it with or forward to it in Feishu',
    does: 'Groups feedback into themes with quotes and counts, and links existing GitHub issues.',
    reports: 'Here, Mondays at 9 AM',
    connectors: [],
    schedules: [
      {
        id: 'weekly-themes',
        when: 'Mondays at 9 AM',
        what: 'Themes of the week',
        rrule: '0 9 * * 1',
        prompt:
          'Group last week’s feedback that people sent me in Feishu into themes with the feedback-themes skill, biggest first. Link existing GitHub issues.'
      }
    ],
    events: [],
    skills: ['feedback-themes'],
    needsSetup: IN_FEISHU_USES_GH,
    example: [
      'Top theme: pasting in the Windows terminal, 7 people, linked #640.',
      'New this week: 3 people asked to export a bot.'
    ]
  },
  {
    id: 'bug-intake',
    category: 'support',
    name: 'Bug report intake',
    line: 'Turns bug reports in Feishu into GitHub issues with repro steps.',
    firstChat:
      'Mention it with a bug report in your Feishu group. It drafts a GitHub issue with repro steps and files it only after you approve.',
    mascot: 'Q1',
    watches: 'Bug reports people mention it with in Feishu',
    does: 'Drafts a GitHub issue with repro steps for each bug report; files it once approved.',
    reports: 'In the Feishu thread, when a bug is reported',
    connectors: [],
    schedules: [],
    events: [],
    skills: ['issue-triage'],
    needsSetup: IN_FEISHU_USES_GH,
    example: [
      'Drafted: “Terminal freezes after sleep on macOS 27”, steps from the thread.',
      'Possible duplicate of #702.'
    ]
  },
  {
    id: 'issue-triage',
    category: 'support',
    name: 'GitHub issue triage',
    line: 'Labels new issues, finds duplicates and asks for missing details.',
    firstChat:
      'Goes through the last week of new issues in a repo you pick and proposes labels and duplicates here.',
    mascot: 'R3',
    watches: 'New issues in the repos you pick',
    does: 'Proposes labels and duplicates, and lists missing details, for each new issue.',
    reports: 'Here, when an issue is opened',
    connectors: ['github'],
    schedules: [],
    events: [
      {
        id: 'issue-opened',
        name: 'When an issue is opened: propose labels and duplicates',
        source: 'github',
        event: 'issue_opened',
        prompt:
          'An issue was opened. Triage it with the issue-triage skill and post the proposed labels, likely duplicate and missing details here. Change nothing on GitHub unless my owner said I can.'
      }
    ],
    skills: ['issue-triage'],
    needsSetup: GITHUB_EVENTS,
    example: [
      '#2210: bug, windows, duplicate of #2188.',
      '#2214 has no version or steps. Ask for them?'
    ]
  }
]
