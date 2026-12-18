import type { IDecoration, IDecorationOptions, IMarker, Terminal } from '@xterm/xterm'

/** Pin an xterm marker to an absolute buffer row; null when xterm rejects the offset. */
export function registerTerminalMarkerAtRow(terminal: Terminal, row: number): IMarker | null {
  try {
    const buffer = terminal.buffer.active
    return terminal.registerMarker(row - (buffer.baseY + buffer.cursorY)) ?? null
  } catch {
    return null
  }
}

/** Attach a decoration; null when xterm rejects it (it throws on a negative or
 *  fractional x/width/height, see terminal-search-safe-find.ts). */
export function registerTerminalDecoration(
  terminal: Terminal,
  options: IDecorationOptions
): IDecoration | null {
  try {
    return terminal.registerDecoration(options) ?? null
  } catch {
    return null
  }
}

/** Dispose a marker or decoration a disposed terminal may already have released. */
export function safeDisposeTerminalResource(resource: { dispose(): void } | null): void {
  try {
    resource?.dispose()
  } catch {
    /* a disposed terminal already released it */
  }
}
