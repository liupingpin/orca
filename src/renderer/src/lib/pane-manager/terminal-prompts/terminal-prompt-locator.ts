import type { IBufferLine } from '@xterm/xterm'
import { AGENT_STATUS_MAX_FIELD_LENGTH } from '../../../../../shared/agent-status/contracts/agent-status-field-normalization'

/** The slice of an xterm buffer the locator reads; kept narrow so tests can script it. */
export type PromptLocatorBuffer = {
  length: number
  getLine(y: number): IBufferLine | undefined
}

/** Reads transcript rows at most once and answers where prompts sit. */
export type PromptRowReader = {
  /** Whether the prompt with this needle starts on row `y`; it may run on over the rows below. */
  matches(y: number, needle: string): boolean
  /** The prompt text when row `y` opens with an agent prompt glyph, else null. */
  glyphPrompt(y: number): string | null
}

/** Characters of a prompt that must appear in the buffer for a row to count as its transcript line. */
export const PROMPT_NEEDLE_CHARS = 48
/** Rows below the start row that may carry the rest of a prompt: soft wraps and hard line breaks. */
const MAX_CONTINUATION_ROWS = 4
/** Glyphs agent TUIs put in front of a user turn: Claude `>`, Codex `›`, others `❯` / `»`.
 *  Shell prompts (`$`, `%`, `#`) stay out — they head commands, not questions. */
const AGENT_PROMPT_GLYPH_PATTERN = /^\s*[>❯›»]\s+(\S.*)$/u

const stripWhitespace = (value: string): string => value.replace(/\s+/g, '')

function capChars(value: string, max: number): string {
  let end = 0
  let count = 0
  for (const char of value) {
    if (count === max) {
      break
    }
    end += char.length
    count += 1
  }
  return value.slice(0, end)
}

/** One trimmed line, capped like the hook's prompt field so both sources look alike. */
export function normalizePromptText(prompt: string): string {
  return capChars(prompt.replace(/\s+/g, ' ').trim(), AGENT_STATUS_MAX_FIELD_LENGTH)
}

/** What buffer rows are matched against: the head of the prompt with every space removed,
 *  because soft wraps drop spaces at row edges and TUIs pad prompts inside frames. */
export function buildPromptNeedle(text: string): string {
  return capChars(stripWhitespace(text), PROMPT_NEEDLE_CHARS)
}

export function promptTextContains(text: string, needle: string): boolean {
  return needle.length > 0 && stripWhitespace(text).includes(needle)
}

type RowText = { raw: string; stripped: string; wrapped: boolean; joined: string | null }

/** `maxRow` is the last transcript row: the cursor row below it is the composer. */
export function createPromptRowReader(
  buffer: PromptLocatorBuffer,
  maxRow: number
): PromptRowReader {
  const rows = new Map<number, RowText | null>()
  const row = (y: number): RowText | null => {
    if (y < 0 || y > maxRow) {
      return null
    }
    let cached = rows.get(y)
    if (cached === undefined) {
      const line = buffer.getLine(y)
      const raw = line?.translateToString(true) ?? ''
      cached = line
        ? { raw, stripped: stripWhitespace(raw), wrapped: line.isWrapped, joined: null }
        : null
      rows.set(y, cached)
    }
    return cached
  }
  /** Row `y` plus the rows below it, so a prompt the TUI broke over several rows still matches. */
  const joined = (y: number, first: RowText): string => {
    if (first.joined === null) {
      let text = first.stripped
      for (let offset = 1; offset <= MAX_CONTINUATION_ROWS; offset += 1) {
        const next = row(y + offset)
        if (!next) {
          break
        }
        text += next.stripped
      }
      first.joined = text
    }
    return first.joined
  }
  return {
    matches: (y, needle) => {
      const first = row(y)
      if (!first || needle.length === 0) {
        return false
      }
      if (first.stripped.includes(needle)) {
        return true
      }
      // Why: the match must begin on this row; the rows below get their own turn.
      const at = joined(y, first).indexOf(needle)
      return at !== -1 && at < first.stripped.length
    },
    glyphPrompt: (y) => {
      const first = row(y)
      const match = first && AGENT_PROMPT_GLYPH_PATTERN.exec(first.raw)
      if (!match) {
        return null
      }
      let text = match[1] ?? ''
      for (let offset = 1; offset <= MAX_CONTINUATION_ROWS; offset += 1) {
        const next = row(y + offset)
        if (!next?.wrapped) {
          break
        }
        text += ` ${next.raw}`
      }
      return normalizePromptText(text)
    }
  }
}
