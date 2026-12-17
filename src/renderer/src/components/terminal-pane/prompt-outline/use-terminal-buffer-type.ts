import { useCallback, useSyncExternalStore } from 'react'
import type { Terminal } from '@xterm/xterm'

export type TerminalBufferType = 'normal' | 'alternate'

const noopUnsubscribe = (): void => undefined

/** Which screen the terminal shows; re-renders when a program enters or leaves the alternate screen. */
export function useTerminalBufferType(terminal: Terminal | null): TerminalBufferType {
  const subscribe = useCallback(
    (listener: () => void): (() => void) => {
      const buffer = terminal?.buffer
      // Why: Terminal stubs and headless terminals have no buffer events; they stay on the normal screen.
      if (typeof buffer?.onBufferChange !== 'function') {
        return noopUnsubscribe
      }
      const disposable = buffer.onBufferChange(listener)
      return () => disposable.dispose()
    },
    [terminal]
  )
  const getSnapshot = useCallback(
    (): TerminalBufferType =>
      terminal?.buffer?.active?.type === 'alternate' ? 'alternate' : 'normal',
    [terminal]
  )
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
