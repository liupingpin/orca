import { isFreshNonDoneAgentStatus } from '../../../../../../shared/agent-status/contracts/agent-status-freshness'
import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { makePaneKey } from '../../../../../../shared/workspace-layout/stable-pane-id'
import { isTuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent-config'
import { isClipboardTextTooLargeError } from '../../../../../../shared/clipboard/clipboard-text'
import type { PaneForegroundAgentEntry } from '@/store/slices/agent-status/pane-authority/pane-foreground-agent'

// Feishu tucks a block's whole record map into an attribute, so a long table copy is mostly markup.
const MAX_LINK_HTML_BYTES = 8 * 1024 * 1024

export type PaneAgentEvidence = {
  agentStatusByPaneKey: ReadonlyMap<string, AgentStatusEntry>
  paneForegroundAgentByPaneKey: Readonly<Record<string, PaneForegroundAgentEntry>>
  tabId: string
  leafId: string
}

/**
 * Whether a live TUI agent rather than a shell reads this pane's paste. Unlike paste encoding, a
 * false positive rewrites what a shell receives, so this wants positive evidence: a launch record
 * can outlive its process, and without a process read or OSC 133 nothing says an idle ('done') or
 * stale agent has not already exited. A miss only keeps the text literal.
 */
export function paneHostsPasteAgent({
  agentStatusByPaneKey,
  paneForegroundAgentByPaneKey,
  tabId,
  leafId
}: PaneAgentEvidence): boolean {
  let paneKey: string
  try {
    paneKey = makePaneKey(tabId, leafId)
  } catch {
    return false
  }
  const foreground = paneForegroundAgentByPaneKey[paneKey]
  if (foreground?.shellForeground === true || foreground?.routingRevoked === true) {
    return false
  }
  if (foreground?.agentEvidence === 'process-read' && isTuiAgent(foreground.agent)) {
    return true
  }
  const entry = agentStatusByPaneKey.get(paneKey)
  return isFreshNonDoneAgentStatus(entry) && isTuiAgent(entry?.agentType)
}

/** The clipboard's HTML flavor for link recovery, or '' when it is absent, too large or unreadable. */
export function readClipboardHtmlForLinks(): Promise<string> {
  return Promise.resolve()
    .then(() => window.api.ui.readClipboardHtml({ maxBytes: MAX_LINK_HTML_BYTES }))
    .catch((error: unknown) => {
      if (!isClipboardTextTooLargeError(error)) {
        console.warn('[paste] failed to read clipboard HTML:', error)
      }
      return ''
    })
}

/** Given only for an agent pane, so its prompt keeps rich-text links while shells stay literal. */
export function paneClipboardHtmlReader(
  evidence: PaneAgentEvidence,
  readHtml: () => Promise<string> = readClipboardHtmlForLinks
): (() => Promise<string>) | undefined {
  return paneHostsPasteAgent(evidence) ? readHtml : undefined
}
