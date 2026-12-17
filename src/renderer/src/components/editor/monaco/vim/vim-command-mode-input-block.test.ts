// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import { createVimCommandModeInputBlock } from './vim-command-mode-input-block'

type EditContextHost = HTMLElement & { editContext?: unknown }

function fakeEditor(options: { editContext?: boolean; textArea?: boolean } = {}) {
  const dom = document.createElement('div')
  let node: EditContextHost | null = null
  let textArea: HTMLTextAreaElement | null = null
  if (options.editContext !== false) {
    node = document.createElement('div')
    node.className = 'native-edit-context'
    node.editContext = { id: 'ctx' }
    dom.appendChild(node)
  }
  if (options.textArea) {
    textArea = document.createElement('textarea')
    textArea.className = 'inputarea'
    dom.appendChild(textArea)
  }
  return { instance: { getDomNode: () => dom }, dom, node, textArea }
}

describe('createVimCommandModeInputBlock', () => {
  it('detaches the edit context for a command mode and gives the same one back for insert', () => {
    const { instance, node } = fakeEditor()
    const original = node?.editContext
    const block = createVimCommandModeInputBlock(instance)

    block.setCommandMode(true)
    block.setCommandMode(true)
    expect(node?.editContext).toBeUndefined()

    block.setCommandMode(false)
    block.setCommandMode(false)
    expect(node?.editContext).toBe(original)
  })

  it('marks the legacy textarea readonly when that is the surface in use', () => {
    const { instance, textArea } = fakeEditor({ editContext: false, textArea: true })
    const block = createVimCommandModeInputBlock(instance)

    block.setCommandMode(true)
    expect(textArea?.readOnly).toBe(true)

    block.setCommandMode(false)
    expect(textArea?.readOnly).toBe(false)
  })

  it('never moves focus, because Monaco paints the caret only while it holds focus', () => {
    const { instance, dom, node } = fakeEditor()
    document.body.appendChild(dom)
    node?.setAttribute('tabindex', '0')
    node?.focus()
    const block = createVimCommandModeInputBlock(instance)

    block.setCommandMode(true)

    expect(document.activeElement).toBe(node)
  })

  it('restores text entry on dispose, whatever mode it was left in', () => {
    const { instance, node } = fakeEditor()
    const original = node?.editContext
    const block = createVimCommandModeInputBlock(instance)
    block.setCommandMode(true)

    block.dispose()

    expect(node?.editContext).toBe(original)
  })

  it('does nothing when the editor exposes neither surface', () => {
    const block = createVimCommandModeInputBlock({ getDomNode: () => null })

    expect(() => {
      block.setCommandMode(true)
      block.dispose()
    }).not.toThrow()
  })
})
