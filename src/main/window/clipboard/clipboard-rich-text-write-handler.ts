import type { IpcHandleRegistrar } from '../../ipc/lazy-ipc-handle-group'
import { assertTrustedClipboardTextSender } from './clipboard-ipc-sender-trust'
import { publishClipboardOperation } from './clipboard-text-publisher'
import { writeClipboardRichTextAndVerify } from './clipboard-text-write-verify'
import { assertRichClipboardPayloadWithinLimitWithYield } from '../../../shared/clipboard/clipboard-rich-text'

export function registerClipboardRichTextWriteHandler(ipc: IpcHandleRegistrar): void {
  // Text + HTML in one write so docs paste a real table and plain-text targets get Markdown.
  ipc.handle('clipboard:writeRichText', async (event, payload: unknown) => {
    assertTrustedClipboardTextSender(event)
    const safePayload = await assertRichClipboardPayloadWithinLimitWithYield(payload)
    const retainedBytes = (safePayload.text.length + safePayload.html.length) * 2
    return publishClipboardOperation(retainedBytes, () =>
      writeClipboardRichTextAndVerify(safePayload)
    )
  })
}
