import { afterEach, describe, expect, it, vi } from 'vitest'
import { writeWebRichClipboardText } from './web-clipboard-api'

class FakeClipboardItem {
  constructor(readonly items: Record<string, Blob>) {}
}

const richPayload = { text: 'a | b', html: '<table><tr><td>a</td><td>b</td></tr></table>' }

function installCopyEventDocument(execCommandResult = true): {
  setData: ReturnType<typeof vi.fn>
  execCommand: ReturnType<typeof vi.fn>
} {
  const setData = vi.fn()
  const listeners = new Set<(event: unknown) => void>()
  const execCommand = vi.fn(() => {
    for (const listener of listeners) {
      listener({
        clipboardData: { setData },
        stopImmediatePropagation: () => {},
        preventDefault: () => {}
      })
    }
    return execCommandResult
  })
  vi.stubGlobal('document', {
    execCommand,
    addEventListener: (_type: string, listener: (event: unknown) => void) =>
      listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: unknown) => void) =>
      listeners.delete(listener)
  })
  return { setData, execCommand }
}

async function readFlavors(item: FakeClipboardItem): Promise<Record<string, string>> {
  const flavors: Record<string, string> = {}
  for (const [flavor, blob] of Object.entries(item.items)) {
    flavors[flavor] = `${blob.type}:${await blob.text()}`
  }
  return flavors
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('writeWebRichClipboardText', () => {
  it('writes one ClipboardItem with both flavors before awaiting anything', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('ClipboardItem', FakeClipboardItem)
    vi.stubGlobal('navigator', { clipboard: { write } })

    const result = writeWebRichClipboardText(richPayload)
    // write() only counts inside the click's activation window.
    expect(write).toHaveBeenCalledTimes(1)
    await expect(result).resolves.toBeUndefined()

    const items: unknown = write.mock.calls[0]?.[0]
    expect(Array.isArray(items) && items.length).toBe(1)
    const item: unknown = Array.isArray(items) ? items[0] : null
    expect(item).toBeInstanceOf(FakeClipboardItem)
    if (item instanceof FakeClipboardItem) {
      await expect(readFlavors(item)).resolves.toEqual({
        'text/plain': `text/plain:${richPayload.text}`,
        'text/html': `text/html:${richPayload.html}`
      })
    }
  })

  it('serves both flavors through the copy event without ClipboardItem', async () => {
    vi.stubGlobal('navigator', {})
    const clipboard = installCopyEventDocument()

    await expect(writeWebRichClipboardText(richPayload)).resolves.toBeUndefined()
    expect(clipboard.setData.mock.calls).toEqual([
      ['text/plain', richPayload.text],
      ['text/html', richPayload.html]
    ])
  })

  it('falls back to the copy event when the async write is permission-gated', async () => {
    const write = vi.fn().mockRejectedValue(new Error('denied'))
    vi.stubGlobal('ClipboardItem', FakeClipboardItem)
    vi.stubGlobal('navigator', { clipboard: { write } })
    const clipboard = installCopyEventDocument()

    await expect(writeWebRichClipboardText(richPayload)).resolves.toBeUndefined()
    expect(clipboard.setData).toHaveBeenCalledWith('text/html', richPayload.html)
  })

  it('rejects instead of reporting success when every path fails', async () => {
    const write = vi.fn().mockRejectedValue(new Error('denied'))
    vi.stubGlobal('ClipboardItem', FakeClipboardItem)
    vi.stubGlobal('navigator', { clipboard: { write } })
    installCopyEventDocument(false)
    await expect(writeWebRichClipboardText(richPayload)).rejects.toThrow('denied')

    vi.stubGlobal('navigator', {})
    await expect(writeWebRichClipboardText(richPayload)).rejects.toThrow(
      'Clipboard write is unavailable in this browser context'
    )
  })
})
