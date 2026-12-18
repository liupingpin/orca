// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import { pasteTerminalClipboard } from './terminal-clipboard-paste'

const HTML = '<p>See <a href="https://a.dev/1">CL 1 fix</a> now</p>'

function readContent(text: string) {
  return vi.fn().mockResolvedValue({ text, filePaths: [], linkHtml: '', hasImage: null })
}

describe('terminal clipboard paste links', () => {
  it('pastes rich-text links as Markdown when the pane gives an HTML reader', async () => {
    const pasteText = vi.fn().mockResolvedValue(true)
    await pasteTerminalClipboard({
      readClipboardContent: readContent('See CL 1 fix now'),
      readClipboardHtml: vi.fn().mockResolvedValue(HTML),
      saveClipboardImageAsTempFile: vi.fn(),
      pasteText
    })
    expect(pasteText).toHaveBeenCalledWith('See [CL 1 fix](https://a.dev/1) now')
  })

  it('keeps a shell paste literal', async () => {
    const pasteText = vi.fn().mockResolvedValue(true)
    await pasteTerminalClipboard({
      readClipboardContent: readContent('See CL 1 fix now'),
      saveClipboardImageAsTempFile: vi.fn(),
      pasteText
    })
    expect(pasteText).toHaveBeenCalledWith('See CL 1 fix now')
  })
})
