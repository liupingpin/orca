// An MCP server the bot is asked to use isn't blocked by a signed-out native connector (#69097).
import { describe, expect, it } from 'vitest'
import { BOT_AGENTS } from '../../shared/bot-types'
import { botRulesSections } from './bot-preamble'
import { withTeamSharingOn } from './team-share/team-sharing-switch.test-fixture'

/** The one line of `text` holding `needle`, so a clause is checked in its own bullet. */
function bullet(text: string, needle: string): string {
  const lines = text.split('\n').filter((line) => line.includes(needle))
  expect(lines).toHaveLength(1)
  return lines[0]!
}

// Fork: Feishu is the only built-in connector (no Slack/Linear/Google offers), so the native-setup
// line is Feishu's; the MCP route and attribution rules are upstream's.
function expectMcpRoute(): void {
  for (const agent of BOT_AGENTS) {
    const { identity } = botRulesSections(agent)

    const feishuLine = bullet(identity, 'Feishu: check its connection with `orca bot connectors`')
    expect(feishuLine).toContain(
      'never ask for a token or credentials in chat, and never work around it.'
    )
    expect(feishuLine).not.toContain('signed out here')

    const mcpLine = bullet(identity, 'MCP servers')
    expect(mcpLine).toContain('skip native setup and are not working around signed-out connectors')
    expect(mcpLine).toContain('`orca bot tools`')
    expect(mcpLine).toContain('pass on its own sign-in error.')

    const woken = bullet(identity, 'Where you were woken')
    expect(woken).toContain('Never post a second copy there or post as your owner.')

    const work = bullet(identity, 'Everything else is work, done as your owner')
    expect(work).toContain('GitHub with `gh` (`issue|pr view|checks|diff|edit|comment|review`')

    const attribution = bullet(identity, 'Attribution & reviews:')
    expect(attribution).toContain('on `gh` or MCP writes for non-owners')
  }
}

describe('bot rules for an MCP server while a native connector is signed out', () => {
  it('use it when asked, keep native setup and the waking place, and attribute it', () => {
    expectMcpRoute()
  })

  describe('with team sharing on', () => {
    withTeamSharingOn()

    it('say the same', () => {
      expectMcpRoute()
    })
  })
})
