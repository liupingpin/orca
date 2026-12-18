import { describe, expect, it } from 'vitest'
import { CLIPBOARD_TEXT_WRITE_TOO_LARGE_ERROR } from './clipboard-text'
import {
  CLIPBOARD_RICH_TEXT_INVALID_PAYLOAD_ERROR,
  assertRichClipboardPayloadWithinLimit,
  assertRichClipboardPayloadWithinLimitWithYield
} from './clipboard-rich-text'

const oversized = 'copied-secret-token-value'.repeat(900_000)

describe('rich clipboard payload limits', () => {
  it('returns only the text and html fields of an accepted payload', () => {
    const payload = { text: 'a | b', html: '<table></table>', rtf: 'x' }

    expect(assertRichClipboardPayloadWithinLimit(payload)).toEqual({
      text: 'a | b',
      html: '<table></table>'
    })
  })

  it('rejects payloads whose text or html is not a string', () => {
    expect(() => assertRichClipboardPayloadWithinLimit({ text: 'a', html: 1 })).toThrow(
      CLIPBOARD_RICH_TEXT_INVALID_PAYLOAD_ERROR
    )
    expect(() => assertRichClipboardPayloadWithinLimit(null)).toThrow(
      CLIPBOARD_RICH_TEXT_INVALID_PAYLOAD_ERROR
    )
    expect(() => assertRichClipboardPayloadWithinLimit('a | b')).toThrow(
      CLIPBOARD_RICH_TEXT_INVALID_PAYLOAD_ERROR
    )
  })

  it('applies the write size gate to each flavor', () => {
    expect(() => assertRichClipboardPayloadWithinLimit({ text: 'a', html: oversized })).toThrow(
      CLIPBOARD_TEXT_WRITE_TOO_LARGE_ERROR
    )
    expect(() =>
      assertRichClipboardPayloadWithinLimit({ text: oversized, html: '<p>a</p>' })
    ).toThrow(CLIPBOARD_TEXT_WRITE_TOO_LARGE_ERROR)
  })

  it('applies the same validation on the yielding variant', async () => {
    await expect(
      assertRichClipboardPayloadWithinLimitWithYield({ text: 'a', html: '<p>a</p>' })
    ).resolves.toEqual({ text: 'a', html: '<p>a</p>' })
    await expect(
      assertRichClipboardPayloadWithinLimitWithYield({ text: 'a', html: oversized })
    ).rejects.toThrow(CLIPBOARD_TEXT_WRITE_TOO_LARGE_ERROR)
    await expect(
      assertRichClipboardPayloadWithinLimitWithYield({ html: '<p>a</p>' })
    ).rejects.toThrow(CLIPBOARD_RICH_TEXT_INVALID_PAYLOAD_ERROR)
  })
})
