import type { IDisposable, IMarker, Terminal } from '@xterm/xterm'
import {
  registerTerminalMarkerAtRow,
  safeDisposeTerminalResource
} from '../terminal-scroll/terminal-buffer-marker'
import {
  buildPromptNeedle,
  createPromptRowReader,
  normalizePromptText,
  type PromptRowReader
} from './terminal-prompt-locator'
import {
  findUnclaimedScannedPrompt,
  livePromptLine,
  publishPromptEntries,
  TERMINAL_PROMPT_LOCATE_ATTEMPTS,
  type InternalPromptEntry as InternalEntry,
  type TerminalPromptEntry
} from './terminal-prompt-entries'

export type { TerminalPromptEntry, TerminalPromptUnreachable } from './terminal-prompt-entries'
export { TERMINAL_PROMPT_LOCATE_ATTEMPTS } from './terminal-prompt-entries'

/**
 * Per-terminal index of the user's prompts and where each one sits in the
 * buffer, kept in transcript order. Hook events supply exact text; the row is
 * found once the TUI has painted it and pinned with an xterm marker so it
 * rides scroll, trim and reflow. Rows without a hook (other agents, restored
 * sessions) are recovered by scanning for the agent's prompt glyph.
 */
export type TerminalPromptIndex = {
  /** While anyone listens, output keeps the scan current, so rows without a hook show up live. */
  subscribe(listener: () => void): () => void
  /** Referentially stable, entry by entry, until something about it changes. */
  getSnapshot(): readonly TerminalPromptEntry[]
  /** Live row for an entry — markers move as scrollback trims; null when unlocated. */
  resolveLine(id: string): number | null
  recordPrompt(prompt: string, submittedAt?: number): void
  /** Reconcile with the buffer now, indexing agent-glyph rows nobody recorded. */
  scanBuffer(): void
  dispose(): void
}

// Why: coalesce streamed output the same way the box-table tracker does.
const PASS_THROTTLE_MS = 150
// Why: a session that outlives its scrollback keeps only this many prompts.
export const TERMINAL_PROMPT_INDEX_MAX_ENTRIES = 300
const SCAN_LOOKBACK_ROWS = 2_000
const XTERM_DEFAULT_SCROLLBACK = 1_000
const NOOP_DISPOSABLE: IDisposable = { dispose: () => undefined }

// Keyed by object: the pane registry only knows a pane's terminal as an opaque value.
const indexesByTerminal = new WeakMap<object, TerminalPromptIndex>()

export function getTerminalPromptIndex(terminal: object): TerminalPromptIndex | null {
  return indexesByTerminal.get(terminal) ?? null
}

export function installTerminalPromptIndex(terminal: Terminal): IDisposable {
  // Why: Terminal stubs and headless terminals have no marker API; the feature stays off there.
  if (typeof terminal.registerMarker !== 'function' || !terminal.buffer?.active) {
    return NOOP_DISPOSABLE
  }
  const index = createIndex(terminal)
  indexesByTerminal.set(terminal, index)
  return index
}

function createIndex(terminal: Terminal): TerminalPromptIndex {
  const listeners = new Set<() => void>()
  const entries: InternalEntry[] = []
  let snapshot: readonly TerminalPromptEntry[] | null = null
  let nextId = 0
  let passTimer: ReturnType<typeof setTimeout> | null = null
  // Why: a marker lost its row since the last publish; the next pass must publish even if it finds nothing.
  let dirty = false
  // Why: rows above this marker were already scanned; a trim disposes it and forces a full pass.
  let scanFloor: IMarker | null = null
  let disposed = false

  const active = (): Terminal['buffer']['active'] => terminal.buffer.active
  const cursorRow = (): number => active().baseY + active().cursorY
  // Why: xterm only trims rows once the buffer holds rows + scrollback lines.
  const bufferFull = (): boolean =>
    active().length >= terminal.rows + (terminal.options.scrollback ?? XTERM_DEFAULT_SCROLLBACK)
  const liveLine = livePromptLine

  const notify = (): void => {
    snapshot = null
    for (const listener of listeners) {
      listener()
    }
  }

  const releaseMarker = (entry: InternalEntry): void => {
    const marker = entry.marker
    entry.marker = null
    safeDisposeTerminalResource(marker)
  }

  const anchor = (entry: InternalEntry, row: number): boolean => {
    const marker = registerTerminalMarkerAtRow(terminal, row)
    if (!marker) {
      return false
    }
    entry.marker = marker
    entry.wasAnchored = true
    marker.onDispose(() => {
      // Why: our own release nulls the field first; only xterm's disposal is a state change.
      // xterm disposes a marker the same way for a trim, a screen erase and a clear, so the
      // next pass looks for the row again and reads the buffer to tell which it was.
      if (disposed || entry.marker !== marker) {
        return
      }
      entry.marker = null
      entry.attempts = 0
      dirty = true
      schedulePass()
    })
    return true
  }

  const createEntry = (text: string, submittedAt: number | null): InternalEntry => ({
    id: `prompt-${nextId++}`,
    text,
    submittedAt,
    needle: buildPromptNeedle(text),
    marker: null,
    wasAnchored: false,
    attempts: 0,
    published: null
  })

  const enforceCap = (): void => {
    while (entries.length > TERMINAL_PROMPT_INDEX_MAX_ENTRIES) {
      releaseMarker(entries.shift()!)
    }
  }

  /** Drop anchors whose row no longer shows the prompt: Ink-style TUIs draw a
   *  turn in their live region first, then commit it higher up and repaint
   *  those rows with chrome. Only the screen gets repainted; scrollback is immutable. */
  const releaseStaleAnchors = (reader: PromptRowReader): boolean => {
    const { baseY } = active()
    let changed = false
    for (const entry of entries) {
      const line = liveLine(entry)
      if (line !== null && line >= baseY && !reader.matches(line, entry.needle)) {
        releaseMarker(entry)
        entry.attempts = 0
        changed = true
      }
    }
    return changed
  }

  /**
   * One ascending sweep over the rows between two anchored prompts. The gap's
   * unlocated entries claim rows in transcript order (the earliest pending prompt
   * wins a matching row), and beyond `scanFrom` a glyph row nobody claims becomes
   * a new entry, spliced in ahead of whatever in the gap is still unlocated.
   */
  const sweepGap = (
    reader: PromptRowReader,
    from: number,
    to: number,
    pending: InternalEntry[],
    endEntry: InternalEntry | null,
    scanFrom: number
  ): boolean => {
    for (const entry of pending) {
      entry.attempts += 1
    }
    const waiting = [...pending]
    let changed = false
    for (let y = waiting.length > 0 ? from : Math.max(from, scanFrom); y <= to; y += 1) {
      const claimant = waiting.findIndex((entry) => reader.matches(y, entry.needle))
      if (claimant !== -1) {
        if (anchor(waiting[claimant]!, y)) {
          waiting.splice(claimant, 1)
          changed = true
        }
        continue
      }
      if (y < scanFrom) {
        continue
      }
      const text = reader.glyphPrompt(y)
      if (text === null) {
        continue
      }
      const entry = createEntry(text, null)
      if (!anchor(entry, y)) {
        continue
      }
      const before = waiting[0] ?? endEntry
      entries.splice(before ? entries.indexOf(before) : entries.length, 0, entry)
      changed = true
    }
    return changed
  }

  const reconcile = (scan: boolean): boolean => {
    // Why: the cursor row is the composer; the transcript always sits above it.
    const maxRow = cursorRow() - 1
    const reader = createPromptRowReader(active(), maxRow)
    let changed = releaseStaleAnchors(reader)
    const scanFrom = !scan
      ? Number.POSITIVE_INFINITY
      : scanFloor && !scanFloor.isDisposed
        ? scanFloor.line
        : Math.max(0, maxRow + 1 - SCAN_LOOKBACK_ROWS)
    let gapStart = 0
    let pending: InternalEntry[] = []
    // Why: a sweep splices scan entries into `entries`; walk the order it started with.
    for (const entry of entries.slice()) {
      const line = liveLine(entry)
      if (line !== null) {
        changed = sweepGap(reader, gapStart, line - 1, pending, entry, scanFrom) || changed
        gapStart = line + 1
        pending = []
      } else if (entry.attempts < TERMINAL_PROMPT_LOCATE_ATTEMPTS) {
        pending.push(entry)
      }
    }
    changed = sweepGap(reader, gapStart, maxRow, pending, null, scanFrom) || changed
    if (scan) {
      // Why: the cursor row was skipped as the composer; the next scan starts there.
      safeDisposeTerminalResource(scanFloor)
      scanFloor = registerTerminalMarkerAtRow(terminal, maxRow + 1)
    }
    enforceCap()
    return changed
  }

  const runPass = (scan: boolean): void => {
    if (disposed || active().type === 'alternate') {
      return
    }
    const changed = reconcile(scan)
    if (changed || dirty) {
      dirty = false
      notify()
    }
  }

  const schedulePass = (): void => {
    if (passTimer !== null) {
      return
    }
    passTimer = setTimeout(() => {
      passTimer = null
      // Why: while the list is on screen, rows without a hook must show up as they print.
      runPass(listeners.size > 0)
    }, PASS_THROTTLE_MS)
  }

  const handleWriteParsed = (): void => {
    // Why: idle until a prompt is recorded or someone is watching the list.
    if (entries.length > 0 || listeners.size > 0) {
      schedulePass()
    }
  }

  const recordPrompt = (prompt: string, submittedAt: number = Date.now()): void => {
    if (disposed) {
      return
    }
    const text = normalizePromptText(prompt)
    const needle = buildPromptNeedle(text)
    if (needle.length === 0) {
      return
    }
    const scanned = findUnclaimedScannedPrompt(entries, needle)

    if (scanned) {
      scanned.text = text
      scanned.needle = needle
      scanned.submittedAt = submittedAt
      notify()
      return
    }
    entries.push(createEntry(text, submittedAt))
    enforceCap()
    notify()
    runPass(false)
  }

  const xtermDisposables: IDisposable[] = []
  if (typeof terminal.onWriteParsed === 'function') {
    xtermDisposables.push(terminal.onWriteParsed(handleWriteParsed))
  }
  if (typeof terminal.buffer.onBufferChange === 'function') {
    // Why: rows mean nothing on the alternate screen; subscribers re-read the buffer type.
    xtermDisposables.push(terminal.buffer.onBufferChange(notify))
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => (snapshot ??= publishPromptEntries(entries, bufferFull())),
    resolveLine: (id) => {
      const entry = entries.find((candidate) => candidate.id === id)
      return entry ? liveLine(entry) : null
    },
    recordPrompt,
    scanBuffer: () => runPass(true),
    dispose: () => {
      if (disposed) {
        return
      }
      disposed = true
      if (passTimer !== null) {
        clearTimeout(passTimer)
        passTimer = null
      }
      for (const disposable of xtermDisposables) {
        disposable.dispose()
      }
      for (const entry of entries) {
        releaseMarker(entry)
      }
      safeDisposeTerminalResource(scanFloor)
      listeners.clear()
      indexesByTerminal.delete(terminal)
    }
  }
}
