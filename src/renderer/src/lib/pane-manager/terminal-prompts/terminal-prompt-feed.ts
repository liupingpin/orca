import { parsePaneKey } from '../../../../../shared/workspace-layout/stable-pane-id'
import { findLivePaneByLeafId } from '../pane-manager-registry'
import { getTerminalPromptIndex } from './terminal-prompt-index'

/**
 * Route a prompt from the agent-status pipeline to the index of the terminal
 * hosting that pane. A pane no mounted tab hosts (startup replay, a parked tab)
 * drops the prompt: its row is still in the scrollback the terminal restores,
 * and the glyph scan recovers it there.
 */
export function recordAgentPromptForPane({
  paneKey,
  prompt,
  at
}: {
  paneKey: string
  prompt: string
  at: number
}): void {
  const leafId = parsePaneKey(paneKey)?.leafId
  const pane = leafId === undefined ? null : findLivePaneByLeafId(leafId)
  if (typeof pane?.terminal === 'object' && pane.terminal !== null) {
    getTerminalPromptIndex(pane.terminal)?.recordPrompt(prompt, at)
  }
}

/**
 * Agent-status hook feed: a turn starts with `working`, and its later events
 * (tool use, waits, done) only echo the cached prompt, so record once per change.
 */
export function recordWorkingAgentPrompt(
  paneKey: string,
  { state, prompt }: { state: string; prompt?: string },
  previousPrompt: string | undefined,
  at: number
): void {
  if (state === 'working' && prompt && prompt !== previousPrompt) {
    recordAgentPromptForPane({ paneKey, prompt, at })
  }
}
