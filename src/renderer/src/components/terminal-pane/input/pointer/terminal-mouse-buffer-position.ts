import type { Terminal } from '@xterm/xterm'

export function getTerminalBufferPositionForMouseEvent(
  terminal: Terminal,
  event: MouseEvent
): { x: number; y: number } | null {
  return getTerminalBufferPositionForClientPoint(terminal, event.clientX, event.clientY)
}

/** 1-based buffer cell under a viewport point; y is absolute (viewport row + viewportY). */
export function getTerminalBufferPositionForClientPoint(
  terminal: Terminal,
  clientX: number,
  clientY: number
): { x: number; y: number } | null {
  const screenElement = terminal.element?.querySelector('.xterm-screen')
  if (!screenElement || terminal.cols <= 0 || terminal.rows <= 0) {
    return null
  }

  const rect = screenElement.getBoundingClientRect()
  const relativeX = clientX - rect.left
  const relativeY = clientY - rect.top
  if (relativeX < 0 || relativeY < 0 || relativeX >= rect.width || relativeY >= rect.height) {
    return null
  }

  const cellWidth = rect.width / terminal.cols
  const cellHeight = rect.height / terminal.rows
  if (cellWidth <= 0 || cellHeight <= 0) {
    return null
  }

  return {
    x: Math.floor(relativeX / cellWidth) + 1,
    y: Math.floor(relativeY / cellHeight) + terminal.buffer.active.viewportY + 1
  }
}
