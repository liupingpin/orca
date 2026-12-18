import type { Terminal } from '@xterm/xterm'
import {
  registerTerminalDecoration,
  registerTerminalMarkerAtRow,
  safeDisposeTerminalResource
} from '../terminal-scroll/terminal-buffer-marker'
import { safeTerminalScrollCall } from '../terminal-scroll/terminal-scroll-buffer-snapshot'
import { markTerminalPinnedViewport } from '../terminal-scroll/terminal-scroll-intent'

export const TERMINAL_PROMPT_FLASH_CLASS = 'terminal-prompt-outline-flash'
export const TERMINAL_PROMPT_FLASH_MS = 1_200

/** Briefly tint the row so the eye lands on the prompt after the viewport moves. */
function flashRow(terminal: Terminal, line: number): void {
  const marker = registerTerminalMarkerAtRow(terminal, line)
  if (!marker) {
    return
  }
  // Why: agent TUIs paint their prompt rows with a background; a tint below the
  // cells would vanish there, so it sits above them at low opacity.
  const decoration = registerTerminalDecoration(terminal, {
    marker,
    x: 0,
    width: terminal.cols,
    height: 1,
    layer: 'top'
  })
  if (!decoration) {
    safeDisposeTerminalResource(marker)
    return
  }
  decoration.onRender((element) => {
    element.classList.add(TERMINAL_PROMPT_FLASH_CLASS)
  })
  setTimeout(() => {
    safeDisposeTerminalResource(decoration)
    safeDisposeTerminalResource(marker)
  }, TERMINAL_PROMPT_FLASH_MS)
}

/**
 * Scroll the viewport to a prompt row and keep it there. Returns false when
 * xterm could not scroll (renderer detached); callers treat that as a no-op.
 */
export function jumpTerminalToPromptRow(terminal: Terminal, line: number): boolean {
  if (!safeTerminalScrollCall(() => terminal.scrollToLine(line))) {
    return false
  }
  // Why: after the scroll, or the next output burst snaps the viewport back to the bottom.
  markTerminalPinnedViewport(terminal)
  flashRow(terminal, line)
  return true
}
