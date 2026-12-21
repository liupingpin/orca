import { beforeEach, describe, expect, it, vi } from 'vitest'

const { handlers, removeHandler, clipboardReadText, clipboardWrite, isDashboardPopoutRenderer } =
  vi.hoisted(() => ({
    handlers: new Map<string, (...args: unknown[]) => unknown>(),
    removeHandler: vi.fn(),
    clipboardReadText: vi.fn((): string => ''),
    clipboardWrite: vi.fn(),
    isDashboardPopoutRenderer: vi.fn(() => false)
  }))

const TRUSTED_WEB_CONTENTS_ID = 17

// Electron 43: write() takes a plain {text, html} object and readText() is synchronous.
vi.mock('electron', () => ({
  app: { getPath: vi.fn(() => '/tmp'), isPackaged: false, getAppPath: vi.fn(() => '/app') },
  clipboard: {
    readText: clipboardReadText,
    readBuffer: vi.fn(),
    write: clipboardWrite,
    writeText: vi.fn(),
    readImage: vi.fn(),
    writeImage: vi.fn(),
    writeBuffer: vi.fn(),
    clear: vi.fn()
  },
  ipcMain: {
    removeHandler: (channel: string) => {
      removeHandler(channel)
      handlers.delete(channel)
    },
    handle: (channel: string, handler: (...args: unknown[]) => unknown) =>
      handlers.set(channel, handler)
  },
  nativeImage: { createFromBuffer: vi.fn() }
}))

// Sender trust now comes from the window registry: full-trust windows plus the dashboard (text only).
vi.mock('../../ipc/renderer-requests/main-renderer-sender-trust', () => ({
  isFullTrustRendererSender: (sender: { id?: number }) => sender.id === TRUSTED_WEB_CONTENTS_ID
}))
vi.mock('../app-window-registry', () => ({
  senderIs: (_sender: unknown, kind: string) => kind === 'dashboard' && isDashboardPopoutRenderer()
}))
vi.mock('./clipboard-remote-file-copy', () => ({
  cleanupExpiredRemoteClipboardFiles: vi.fn(async () => undefined),
  scheduleLegacyRemoteClipboardFileCleanup: vi.fn(),
  writeRemoteFileToClipboard: vi.fn()
}))

import { registerClipboardHandlers } from './clipboard-ipc-handlers'

function makeWindowEvent(id: number): { sender: Record<string, unknown> } {
  return {
    sender: {
      id,
      isDestroyed: () => false,
      getType: () => 'window',
      getURL: () => 'file:///index.html'
    }
  }
}

const trustedEvent = makeWindowEvent(TRUSTED_WEB_CONTENTS_ID)
const otherWindowEvent = makeWindowEvent(42)
const payload = { text: 'a | b', html: '<table><tr><td>a</td><td>b</td></tr></table>' }
const oversized = 'copied-secret-token-value'.repeat(900_000)

function invokeWriteRichText(event: unknown, args: unknown): Promise<unknown> {
  const handler = handlers.get('clipboard:writeRichText')
  if (!handler) {
    throw new Error('clipboard:writeRichText handler is not registered')
  }
  return Promise.resolve(handler(event, args))
}

function acceptWrittenText(): void {
  clipboardWrite.mockImplementation((data: { text?: string }) => {
    clipboardReadText.mockReturnValue(data.text ?? '')
  })
}

describe('clipboard:writeRichText', () => {
  beforeEach(() => {
    handlers.clear()
    vi.clearAllMocks()
    clipboardWrite.mockReset()
    clipboardReadText.mockReturnValue('stale clipboard text')
    isDashboardPopoutRenderer.mockReturnValue(false)
    registerClipboardHandlers(async (path) => path)
  })

  it('writes both flavors in one synchronous write and verifies the text read-back', async () => {
    acceptWrittenText()

    await expect(invokeWriteRichText(trustedEvent, payload)).resolves.toBeUndefined()

    expect(clipboardWrite).toHaveBeenCalledTimes(1)
    expect(clipboardWrite.mock.calls[0]?.[0]).toEqual(payload)
    expect(clipboardReadText).toHaveBeenCalledWith()
  })

  it('forwards only the text and html flavors, never extra renderer-supplied ones', async () => {
    acceptWrittenText()

    await expect(
      invokeWriteRichText(trustedEvent, { ...payload, rtf: '{\\rtf1 injected}' })
    ).resolves.toBeUndefined()

    expect(clipboardWrite.mock.calls[0]?.[0]).toEqual(payload)
  })

  it('allows the dashboard popout renderer like the other text writes', async () => {
    isDashboardPopoutRenderer.mockReturnValue(true)
    acceptWrittenText()

    await expect(invokeWriteRichText(otherWindowEvent, payload)).resolves.toBeUndefined()
    expect(clipboardWrite).toHaveBeenCalledTimes(1)
  })

  it('rejects other renderer windows before touching the clipboard', async () => {
    await expect(invokeWriteRichText(otherWindowEvent, payload)).rejects.toThrow(
      'Unauthorized clipboard IPC sender'
    )
    expect(clipboardWrite).not.toHaveBeenCalled()
    expect(clipboardReadText).not.toHaveBeenCalled()
  })

  it('reports a failed write instead of silently succeeding when the text read-back is stale', async () => {
    await expect(invokeWriteRichText(trustedEvent, payload)).rejects.toThrow(
      'Clipboard write verification failed'
    )
    expect(clipboardWrite).toHaveBeenCalledTimes(1)
  })

  it('applies the write size gate to each flavor before writing', async () => {
    await expect(
      invokeWriteRichText(trustedEvent, { ...payload, html: oversized })
    ).rejects.toThrow('Clipboard text is too large to copy safely.')
    await expect(
      invokeWriteRichText(trustedEvent, { ...payload, text: oversized })
    ).rejects.toThrow('Clipboard text is too large to copy safely.')
    expect(clipboardWrite).not.toHaveBeenCalled()
  })

  it('rejects malformed payloads before writing', async () => {
    await expect(invokeWriteRichText(trustedEvent, { text: 'a | b' })).rejects.toThrow(
      'Clipboard rich text payload must provide text and html strings.'
    )
    await expect(invokeWriteRichText(trustedEvent, 'a | b')).rejects.toThrow(
      'Clipboard rich text payload must provide text and html strings.'
    )
    expect(clipboardWrite).not.toHaveBeenCalled()
  })
})
