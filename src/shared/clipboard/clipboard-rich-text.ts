import {
  assertClipboardTextWriteWithinLimit,
  assertClipboardTextWriteWithinLimitWithYield,
  type WriteClipboardTextOptions
} from './clipboard-text'

export type RichClipboardPayload = { text: string; html: string }

export const CLIPBOARD_RICH_TEXT_INVALID_PAYLOAD_ERROR =
  'Clipboard rich text payload must provide text and html strings.'

// Re-validate: the IPC handler receives whatever the renderer sent.
function readRichClipboardPayload(payload: unknown): RichClipboardPayload {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error(CLIPBOARD_RICH_TEXT_INVALID_PAYLOAD_ERROR)
  }
  const text: unknown = Reflect.get(payload, 'text')
  const html: unknown = Reflect.get(payload, 'html')
  if (typeof text !== 'string' || typeof html !== 'string') {
    throw new Error(CLIPBOARD_RICH_TEXT_INVALID_PAYLOAD_ERROR)
  }
  return { text, html }
}

// Synchronous: navigator.clipboard.write() must start inside the click's activation window.
export function assertRichClipboardPayloadWithinLimit(
  payload: unknown,
  options?: WriteClipboardTextOptions
): RichClipboardPayload {
  const fields = readRichClipboardPayload(payload)
  assertClipboardTextWriteWithinLimit(fields.text, options)
  assertClipboardTextWriteWithinLimit(fields.html, options)
  return fields
}

export async function assertRichClipboardPayloadWithinLimitWithYield(
  payload: unknown,
  options?: WriteClipboardTextOptions
): Promise<RichClipboardPayload> {
  const fields = readRichClipboardPayload(payload)
  await assertClipboardTextWriteWithinLimitWithYield(fields.text, options)
  await assertClipboardTextWriteWithinLimitWithYield(fields.html, options)
  return fields
}
