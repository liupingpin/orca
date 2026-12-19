/**
 * Couples a Markdown source editor and its rendered preview in another pane. The panes are
 * separate React trees in separate tab groups, so they meet here, keyed by the source file id,
 * and speak in source line numbers — the one coordinate both share.
 */
export type MarkdownScrollSyncRole = 'editor' | 'preview'

export type MarkdownScrollSyncPeer = {
  /** Bring `line` to the top of this pane without re-publishing the move. */
  revealLine: (line: number) => void
}

export type MarkdownScrollSync = {
  registerPeer: (
    key: string,
    role: MarkdownScrollSyncRole,
    peer: MarkdownScrollSyncPeer
  ) => () => void
  publishLine: (key: string, role: MarkdownScrollSyncRole, line: number) => void
}

// Why: a moved pane emits its own scroll events, which would bounce straight back. The guard is
// armed on the pane being MOVED, never the one scrolling, so the active pane is never throttled
// against itself and the position it finally rests at is never dropped.
const DEFAULT_ECHO_GUARD_MS = 150

function otherRole(role: MarkdownScrollSyncRole): MarkdownScrollSyncRole {
  return role === 'editor' ? 'preview' : 'editor'
}

export function createMarkdownScrollSync(options?: {
  echoGuardMs?: number
  now?: () => number
}): MarkdownScrollSync {
  const echoGuardMs = options?.echoGuardMs ?? DEFAULT_ECHO_GUARD_MS
  const now = options?.now ?? (() => Date.now())
  const peers = new Map<string, Map<MarkdownScrollSyncRole, MarkdownScrollSyncPeer>>()
  const guardedUntil = new Map<string, Map<MarkdownScrollSyncRole, number>>()

  return {
    registerPeer: (key, role, peer) => {
      const byRole = peers.get(key) ?? new Map<MarkdownScrollSyncRole, MarkdownScrollSyncPeer>()
      byRole.set(role, peer)
      peers.set(key, byRole)
      return () => {
        const current = peers.get(key)
        // Why: a remount already replaced this pane; tearing down would unregister its successor.
        if (current?.get(role) !== peer) {
          return
        }
        current.delete(role)
        if (current.size === 0) {
          peers.delete(key)
          guardedUntil.delete(key)
        }
      }
    },
    publishLine: (key, role, line) => {
      const moved = otherRole(role)
      const target = peers.get(key)?.get(moved)
      if (!target) {
        return
      }
      const timestamp = now()
      const guards = guardedUntil.get(key) ?? new Map<MarkdownScrollSyncRole, number>()
      // This pane was just moved for us, so its scroll event is our own echo.
      if (timestamp < (guards.get(role) ?? 0)) {
        return
      }
      guards.set(moved, timestamp + echoGuardMs)
      guardedUntil.set(key, guards)
      target.revealLine(line)
    }
  }
}

export const markdownScrollSync = createMarkdownScrollSync()

/** A rendered block with its source range and offsets relative to the scroll viewport. */
export type PositionedMarkdownBlock = {
  startLine: number
  endLine: number
  top: number
  bottom: number
}

/**
 * The offset (relative to the viewport top) that shows `line` at the top. Inside a block it
 * interpolates by source line, so a long code block keeps moving; nested blocks resolve to the
 * innermost one. Null when no rendered block starts at or before the line.
 */
export function findMarkdownLineOffset(
  blocks: readonly PositionedMarkdownBlock[],
  line: number
): number | null {
  let containing: PositionedMarkdownBlock | null = null
  let before: PositionedMarkdownBlock | null = null
  for (const block of blocks) {
    if (block.startLine <= line && line <= block.endLine) {
      if (
        !containing ||
        block.endLine - block.startLine <= containing.endLine - containing.startLine
      ) {
        containing = block
      }
    } else if (block.endLine < line && (!before || block.endLine >= before.endLine)) {
      before = block
    }
  }
  if (containing) {
    const span = containing.endLine - containing.startLine + 1
    const fraction = (line - containing.startLine) / span
    return containing.top + fraction * (containing.bottom - containing.top)
  }
  return before ? before.bottom : null
}

/**
 * The source line at the viewport top: interpolated inside the innermost block covering the top
 * edge, else the first block below it.
 */
export function findTopVisibleMarkdownLine(
  blocks: readonly PositionedMarkdownBlock[],
  viewportTop: number
): number | null {
  let covering: PositionedMarkdownBlock | null = null
  let below: PositionedMarkdownBlock | null = null
  for (const block of blocks) {
    if (block.bottom <= viewportTop) {
      continue
    }
    if (block.top <= viewportTop) {
      if (!covering || block.endLine - block.startLine <= covering.endLine - covering.startLine) {
        covering = block
      }
    } else if (!below || block.top < below.top) {
      below = block
    }
  }
  if (covering) {
    const height = covering.bottom - covering.top
    const fraction = height > 0 ? (viewportTop - covering.top) / height : 0
    const span = covering.endLine - covering.startLine + 1
    return Math.min(covering.endLine, covering.startLine + Math.floor(fraction * span))
  }
  return below?.startLine ?? null
}

/**
 * For a line outside the rendered window of a virtualized preview: extrapolates the offset from
 * the pixels-per-line of the blocks that are rendered. Null with fewer than two distinct lines.
 */
export function estimateMarkdownLineOffset(
  blocks: readonly PositionedMarkdownBlock[],
  line: number
): number | null {
  if (blocks.length === 0) {
    return null
  }
  let first = blocks[0]
  let last = blocks[0]
  for (const block of blocks) {
    if (block.startLine < first.startLine) {
      first = block
    }
    if (block.endLine > last.endLine) {
      last = block
    }
  }
  const lines = last.endLine - first.startLine + 1
  if (lines < 2 || last.bottom <= first.top) {
    return null
  }
  return first.top + ((line - first.startLine) * (last.bottom - first.top)) / lines
}
