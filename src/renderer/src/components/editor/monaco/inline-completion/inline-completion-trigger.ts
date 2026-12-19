import type { editor, IPosition } from 'monaco-editor'
import {
  INLINE_COMPLETION_MAX_MODEL_CHARS,
  INLINE_COMPLETION_MAX_PREFIX_CHARS,
  INLINE_COMPLETION_MAX_SUFFIX_CHARS,
  type InlineCompletionMode
} from '../../../../../../shared/editor/inline-completion/inline-completion-types'

/** Line endings after which a model has something obvious to add. */
const OPENERS = /(\{|\(|\[|:|,|=>|=|->|\bthen|\bdo)\s*$/u
const COMMENT_START = /(\/\/+|#+|--|\/\*+|^\s*\*+|"""|''')\s*$/u

export type InlineCompletionLineContext = {
  lineBeforeCursor: string
  lineAfterCursor: string
  previousLine: string | null
}

/**
 * Whether a keystroke pause is worth a model round trip.
 *
 * Every automatic request costs about a second of haiku, so the heuristics stay on
 * the side of silence: nothing mid-line, nothing on a blank line under a blank line,
 * nothing until a few characters of the current token exist.
 */
export function shouldAutoTriggerInlineCompletion(args: InlineCompletionLineContext): boolean {
  if (args.lineAfterCursor.trim().length > 0) {
    return false
  }
  const typed = args.lineBeforeCursor.trim()
  if (typed.length === 0) {
    return (args.previousLine?.trim().length ?? 0) > 0
  }
  if (COMMENT_START.test(args.lineBeforeCursor) || OPENERS.test(args.lineBeforeCursor)) {
    return true
  }
  return typed.length >= 3
}

/** Everything the provider checks before it spends a request; the shortcut skips the heuristics. */
export function shouldRequestInlineCompletion(args: {
  mode: InlineCompletionMode
  explicit: boolean
  /** Vim outside Insert mode: keys are commands, so not even the shortcut asks. */
  vimCommandMode: boolean
  modelLength: number
  line: () => InlineCompletionLineContext
}): boolean {
  if (args.mode === 'off' || (!args.explicit && args.mode !== 'auto') || args.vimCommandMode) {
    return false
  }
  if (args.modelLength > INLINE_COMPLETION_MAX_MODEL_CHARS) {
    return false
  }
  return args.explicit || shouldAutoTriggerInlineCompletion(args.line())
}

export function extractInlineCompletionContext(
  model: Pick<
    editor.ITextModel,
    'getOffsetAt' | 'getPositionAt' | 'getValueLength' | 'getValueInRange'
  >,
  position: IPosition
): { prefix: string; suffix: string } {
  const offset = model.getOffsetAt(position)
  const prefixStart = model.getPositionAt(Math.max(0, offset - INLINE_COMPLETION_MAX_PREFIX_CHARS))
  const suffixEnd = model.getPositionAt(
    Math.min(model.getValueLength(), offset + INLINE_COMPLETION_MAX_SUFFIX_CHARS)
  )
  return {
    prefix: model.getValueInRange({
      startLineNumber: prefixStart.lineNumber,
      startColumn: prefixStart.column,
      endLineNumber: position.lineNumber,
      endColumn: position.column
    }),
    suffix: model.getValueInRange({
      startLineNumber: position.lineNumber,
      startColumn: position.column,
      endLineNumber: suffixEnd.lineNumber,
      endColumn: suffixEnd.column
    })
  }
}
