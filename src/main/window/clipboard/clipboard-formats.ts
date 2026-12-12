import { clipboard } from 'electron'

export async function writeClipboardBuffer(format: string, buffer: Buffer): Promise<void> {
  clipboard.writeBuffer(format, buffer)
}

export type ClipboardFormatReader = {
  availableFormats: () => Promise<string[]>
  readBuffer: (format: string, assertByteLength?: (length: number) => void) => Promise<Buffer>
  has: (format: string) => Promise<boolean>
  readHtml: () => Promise<string>
}

// Electron 43 exposes native format names and synchronous pasteboard reads.
export function clipboardFormatSnapshot(): ClipboardFormatReader {
  let formats: string[] | undefined
  const buffers = new Map<string, Buffer>()
  return {
    availableFormats: async () => (formats ??= clipboard.availableFormats()),
    readBuffer: async (format, assertByteLength) => {
      const buffer = buffers.get(format) ?? clipboard.readBuffer(format)
      if (assertByteLength) {
        assertByteLength(buffer.length)
      } else if (buffer.length > 256 * 1024) {
        return Buffer.alloc(0)
      }
      buffers.set(format, buffer)
      return buffer
    },
    has: async (format) => clipboard.has(format),
    readHtml: async () => clipboard.readHTML()
  }
}
