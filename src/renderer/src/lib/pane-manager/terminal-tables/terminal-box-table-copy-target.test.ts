// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import {
  TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE,
  isTerminalBoxTableCopyTarget
} from './terminal-box-table-copy-target'

afterEach(() => {
  document.body.replaceChildren()
})

describe('isTerminalBoxTableCopyTarget', () => {
  it('matches the host element and anything nested inside it', () => {
    const host = document.createElement('div')
    host.setAttribute(TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE, '')
    const button = document.createElement('button')
    const icon = document.createElement('span')
    button.appendChild(icon)
    host.appendChild(button)
    document.body.appendChild(host)

    expect(isTerminalBoxTableCopyTarget(host)).toBe(true)
    expect(isTerminalBoxTableCopyTarget(button)).toBe(true)
    expect(isTerminalBoxTableCopyTarget(icon)).toBe(true)
  })

  it('rejects elements outside a host', () => {
    const screen = document.createElement('div')
    screen.className = 'xterm-screen'
    document.body.appendChild(screen)

    expect(isTerminalBoxTableCopyTarget(screen)).toBe(false)
    expect(isTerminalBoxTableCopyTarget(document.body)).toBe(false)
  })

  it('rejects null, undefined, and non-element targets', () => {
    expect(isTerminalBoxTableCopyTarget(null)).toBe(false)
    expect(isTerminalBoxTableCopyTarget(undefined)).toBe(false)
    expect(isTerminalBoxTableCopyTarget(window)).toBe(false)
    expect(isTerminalBoxTableCopyTarget(document.createTextNode('x'))).toBe(false)
  })
})
