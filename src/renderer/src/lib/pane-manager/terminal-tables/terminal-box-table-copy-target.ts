/** Set on the xterm decoration element that hosts the box-table copy button. */
export const TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE = 'data-terminal-box-table-copy'

/**
 * True when a pointer event landed on (or inside) the copy-button host, so the
 * terminal's own link and gesture handlers leave that click alone.
 */
export function isTerminalBoxTableCopyTarget(target: EventTarget | null | undefined): boolean {
  // Duck-typed: test doubles pass plain objects and node-env tests have no Element global.
  if (typeof target !== 'object' || target === null) {
    return false
  }
  const closest: unknown = Reflect.get(target, 'closest')
  if (typeof closest !== 'function') {
    return false
  }
  return closest.call(target, `[${TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE}]`) !== null
}
