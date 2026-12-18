import { clipboard } from 'electron'
import type { RichClipboardPayload } from '../../../shared/clipboard/clipboard-rich-text'

export const CLIPBOARD_WRITE_VERIFICATION_FAILED_ERROR = 'Clipboard write verification failed'

// Windows-only read-back (silent-write bug #10827); on macOS it can block main on a promised pasteboard item (#58572).
export async function writeClipboardTextAndVerify(text: string): Promise<void> {
  await clipboard.writeText(text)
  if (process.platform === 'win32' && (await clipboard.readText()) !== text) {
    throw new Error(CLIPBOARD_WRITE_VERIFICATION_FAILED_ERROR)
  }
}

// Electron 43 has no ClipboardItem: one synchronous multi-flavor write, then a synchronous read-back.
export function writeClipboardRichTextAndVerify({ text, html }: RichClipboardPayload): void {
  clipboard.write({ text, html })
  // Only text is compared: the OS rewrites the html flavor (CF_HTML headers, fragment markers).
  if (clipboard.readText() !== text) {
    throw new Error(CLIPBOARD_WRITE_VERIFICATION_FAILED_ERROR)
  }
}
