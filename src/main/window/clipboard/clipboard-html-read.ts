import type { IpcHandleRegistrar } from '../../ipc/lazy-ipc-handle-group'
import { clipboardFormatSnapshot } from './clipboard-formats'
import { assertTrustedClipboardSender } from './clipboard-ipc-sender-trust'
import {
  assertClipboardTextWithinLimitWithYield,
  type ReadClipboardTextOptions
} from '../../../shared/clipboard/clipboard-text'

/** Read-only HTML flavor: paste targets read it only to recover link targets text/plain drops. */
export function registerClipboardHtmlReadHandler(ipc: IpcHandleRegistrar): void {
  ipc.handle('clipboard:readHtml', async (event, options?: ReadClipboardTextOptions) => {
    assertTrustedClipboardSender(event)
    return assertClipboardTextWithinLimitWithYield(
      await clipboardFormatSnapshot().readHtml(),
      options
    )
  })
}
