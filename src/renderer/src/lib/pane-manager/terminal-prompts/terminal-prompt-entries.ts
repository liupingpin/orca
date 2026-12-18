import type { IMarker } from '@xterm/xterm'
import { promptTextContains } from './terminal-prompt-locator'

export type TerminalPromptUnreachable = 'trimmed' | 'notFound'

export type TerminalPromptEntry = {
  id: string
  /** The prompt as one line. */
  text: string
  /** Wall-clock ms from the agent hook; null for rows recovered by scanning. */
  submittedAt: number | null
  /** Absolute buffer row of the transcript line; null while unlocated or unreachable. */
  line: number | null
  /** Why the row cannot be jumped to: it trimmed out of scrollback, or was never found. */
  unreachable: TerminalPromptUnreachable | null
}

export type InternalPromptEntry = {
  id: string
  text: string
  submittedAt: number | null
  needle: string
  marker: IMarker | null
  /** Set once a row was ever pinned; only such an entry can have trimmed out. */
  wasAnchored: boolean
  /** Passes spent looking for the row since it was last unanchored. */
  attempts: number
  /** The last published shape, reused while nothing about the entry changed. */
  published: TerminalPromptEntry | null
}

// Bounds the cost of a prompt the TUI never paints (cleared screen, /compact).
export const TERMINAL_PROMPT_LOCATE_ATTEMPTS = 40

export function livePromptLine(entry: InternalPromptEntry): number | null {
  return entry.marker && !entry.marker.isDisposed ? entry.marker.line : null
}

/** Public shapes for the entries, reusing each entry's last one while nothing about it changed. */
export function publishPromptEntries(
  entries: readonly InternalPromptEntry[],
  bufferFull: boolean
): readonly TerminalPromptEntry[] {
  let anchoredAbove = false
  return entries.map((entry) => {
    const line = livePromptLine(entry)
    // A trim only ever removes the top rows, so a pinned row that vanished from a full
    // buffer with no prompt still anchored above it scrolled out; a repainted screen keeps
    // the rows above alive, and the row comes back on the next pass.
    const unreachable: TerminalPromptUnreachable | null =
      line !== null
        ? null
        : entry.wasAnchored && bufferFull && !anchoredAbove && entry.attempts > 0
          ? 'trimmed'
          : entry.attempts >= TERMINAL_PROMPT_LOCATE_ATTEMPTS
            ? 'notFound'
            : null
    anchoredAbove ||= line !== null
    const previous = entry.published
    if (
      previous &&
      previous.line === line &&
      previous.unreachable === unreachable &&
      previous.text === entry.text &&
      previous.submittedAt === entry.submittedAt
    ) {
      return previous
    }
    entry.published = {
      id: entry.id,
      text: entry.text,
      submittedAt: entry.submittedAt,
      line,
      unreachable
    }
    return entry.published
  })
}

/**
 * With the list open, a scan can index the row before the hook fires. The
 * trailing scan entries are the turns no hook has claimed yet, oldest first.
 */
export function findUnclaimedScannedPrompt(
  entries: readonly InternalPromptEntry[],
  needle: string
): InternalPromptEntry | undefined {
  let firstUnclaimed = entries.length
  while (firstUnclaimed > 0 && entries[firstUnclaimed - 1]!.submittedAt === null) {
    firstUnclaimed -= 1
  }
  return entries.slice(firstUnclaimed).find((entry) => promptTextContains(entry.text, needle))
}
