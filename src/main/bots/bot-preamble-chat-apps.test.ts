import { describe, expect, it } from 'vitest'
import { folderWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import { botSessionPreamble } from './bot-preamble'
import { createBotTurnContext } from './bot-turn-context'
import { botSessionInstructions } from './bot-session-instructions'
import { TAKEN } from './bot-turn-rules.test-fixture'

const LARK_APP_LINE =
  '- Feishu / Lark, as yourself: `orca lark find`, `read`, `post`, `react` (`orca lark --help`; never use it in the waking thread — use `orca bot reply`).'

// Fork: Feishu is the only built-in bot connector, so only it adds lines.
describe('per-bot chat app rules', () => {
  it('gives the Feishu lines to a bot on Feishu, and to no other through the shared cache', async () => {
    const feishuBot = {
      id: 'b-feishu',
      name: 'FeishuBot',
      agent: 'claude' as const,
      folderWorkspaceId: 'home-feishu',
      slack: null,
      larkApps: [{ appId: 'cli_a1', region: 'feishu' as const }]
    }
    // A Slack link an older build saved.
    const plainBot = {
      id: 'b-plain',
      name: 'PlainBot',
      agent: 'claude' as const,
      folderWorkspaceId: 'home-plain',
      slack: { appId: 'A1', teamId: 'T1' }
    }
    const fs = { readText: async () => null }
    const preamble = (home: string) =>
      botSessionPreamble(
        [feishuBot, plainBot],
        { workspaceId: folderWorkspaceKey(home), launchDirectory: `/tmp/${home}` },
        fs
      )

    const feishu = await preamble('home-feishu')
    expect(feishu).toContain(LARK_APP_LINE)
    expect(feishu).toContain('--leave-thread')
    const plain = await preamble('home-plain')
    expect(plain).toContain('orca bot connectors')
    expect(plain).not.toContain('orca lark')
    expect(plain).not.toContain('orca slack')
    expect(plain).not.toContain('--leave-thread')
  })

  it('refreshes a running chat on the next turn when connected chat apps change', async () => {
    const fs = {
      readText: async () => null,
      listNames: async () => [],
      replaceText: async () => false,
      writeText: async () => false
    }
    let connected: 'lark'[] = []
    const context = createBotTurnContext(
      fs,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      () => ({ name: 'Scout' }),
      undefined,
      () => connected
    )
    await botSessionInstructions(
      context,
      [{ id: 'b1', name: 'Scout', agent: 'claude', folderWorkspaceId: 'home', slack: null }],
      {
        sessionId: 's1',
        provider: 'claude',
        location: { workspaceId: folderWorkspaceKey('home') },
        providerHandleChain: [],
        instructionsEachStart: false
      },
      '/tmp/scout',
      null,
      fs
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    const msg = {
      kind: 'message' as const,
      role: 'user' as const,
      blocks: [{ type: 'text' as const, text: 'hi' }]
    }
    const first = await context.plan('s1', msg)
    first?.given(TAKEN)

    // No change -> no rules update.
    expect(await context.plan('s1', msg)).toBeNull()

    // Connect Feishu -> next turn receives updated rules containing its line.
    connected = ['lark']
    const updated = await context.plan('s1', msg)
    expect(updated?.text).toContain('[Orca rules update:')
    expect(updated?.text).toContain(LARK_APP_LINE)
    updated?.given(TAKEN)
    expect(await context.plan('s1', msg)).toBeNull()
  })
})
