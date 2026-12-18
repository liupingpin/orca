import { stripLeadingAgentTitleDecoration } from '../../../../../shared/agent-status/title/agent-title-decoration'
import type { TerminalTab } from '../../../../../shared/workspace-layout/terminal-tab-types'

/** The title a terminal-shaped tab draws; with a provider icon shown, the agent's own leading glyph is dropped. */
export function terminalTabDisplayTitle(
  tab: Pick<TerminalTab, 'title' | 'customTitle'>,
  hasAgentIcon: boolean
): string {
  return tab.customTitle ?? (hasAgentIcon ? stripLeadingAgentTitleDecoration(tab.title) : tab.title)
}
