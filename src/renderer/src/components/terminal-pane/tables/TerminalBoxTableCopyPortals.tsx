import { useCallback, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import type { Terminal } from '@xterm/xterm'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import {
  getTerminalBoxTableHoverTracker,
  type TerminalBoxTableHoverSnapshot
} from '@/lib/pane-manager/terminal-tables/terminal-box-table-hover-tracker'
import { TerminalBoxTableCopyButton } from './TerminalBoxTableCopyButton'

const getNoSnapshot = (): TerminalBoxTableHoverSnapshot | null => null

function TerminalBoxTableCopyPortal({
  terminal
}: {
  terminal: Terminal
}): React.JSX.Element | null {
  // Why: stub terminals (tests) carry no tracker; subscribing to an empty
  // store keeps hook order stable instead of skipping the hook.
  const tracker = getTerminalBoxTableHoverTracker(terminal)
  const subscribe = useCallback(
    (listener: () => void): (() => void) => tracker?.subscribe(listener) ?? (() => {}),
    [tracker]
  )
  const getSnapshot = useCallback(
    (): TerminalBoxTableHoverSnapshot | null => tracker?.getSnapshot() ?? null,
    [tracker]
  )
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getNoSnapshot)
  if (!snapshot) {
    return null
  }
  return createPortal(
    // Why: the tracker positions its host over the hovered table inside the
    // pane; the button lives there so it scrolls and hides with the table.
    <TerminalBoxTableCopyButton extraction={snapshot.extraction} />,
    snapshot.element,
    `box-table-copy-${snapshot.extraction.fingerprint}`
  )
}

export function TerminalBoxTableCopyPortals({
  panes
}: {
  panes: readonly Pick<ManagedPane, 'id' | 'terminal'>[]
}): React.JSX.Element {
  return (
    <>
      {panes.map((pane) => (
        <TerminalBoxTableCopyPortal key={pane.id} terminal={pane.terminal} />
      ))}
    </>
  )
}
