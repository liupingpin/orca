import type { PreloadApi } from '../../../../../preload/api-types'
import { savePastedTextAsWebAgentSessionAttachment } from '../agents/web-pasted-text-upload'
import {
  readWebClipboardPasteContent,
  readWebClipboardText
} from '../clipboard/web-clipboard-paste-content'
import {
  clipboardHasImage,
  readClipboardImageThumbnail,
  saveWebClipboardImageAsTempFile,
  writeWebClipboardImage,
  writeWebSecretClipboardText,
  writeWebClipboardText,
  writeWebRichClipboardText
} from '../clipboard/web-clipboard-api'
import { noopUnsubscribe } from '../web-storage'

/** Browser clipboard and native paste/selection stand-ins for the web client's `ui` API. */
export const WEB_UI_CLIPBOARD_API = {
  readClipboardText: readWebClipboardText,
  readClipboardPasteContent: readWebClipboardPasteContent,
  readSelectionClipboardText: () =>
    Promise.reject(new Error('Selection clipboard is unavailable in the web client')),
  // The web terminal reads link HTML from the paste event itself.
  readClipboardHtml: async () => '',
  saveClipboardImageAsTempFile: saveWebClipboardImageAsTempFile,
  savePastedTextAsFile: savePastedTextAsWebAgentSessionAttachment,
  clipboardHasImage,
  // Why empty: a browser has no local paste folder, so restored pastes stay to attach again.
  restoreNativeChatPastes: async () => [],
  onAgentSessionUploadRemoved: () => noopUnsubscribe,
  readClipboardImageThumbnail: () => readClipboardImageThumbnail().catch(() => null),
  writeClipboardText: writeWebClipboardText,
  writeTerminalClipboardText: writeWebClipboardText,
  writeRichClipboardText: writeWebRichClipboardText,
  writeSecretClipboardText: writeWebSecretClipboardText,
  writeSelectionClipboardText: () =>
    Promise.reject(new Error('Selection clipboard is unavailable in the web client')),
  writeClipboardImage: writeWebClipboardImage,
  writeClipboardFile: () => Promise.resolve({ ok: false, reason: 'unsupported-platform' }),
  performNativePaste: () => {
    document.execCommand?.('paste')
  },
  performNativeSelectionAction: async (action) => {
    try {
      return document.execCommand?.(action === 'select-all' ? 'selectAll' : action) === true
    } catch {
      return false
    }
  }
} satisfies Partial<NonNullable<PreloadApi['ui']>>
