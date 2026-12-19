import type { EditorInlineCompletionSettings } from './editor-inline-completion-settings'

export type InlineCompletionMode = NonNullable<
  EditorInlineCompletionSettings['editorInlineCompletion']
>

export type InlineCompletionTrigger = 'auto' | 'manual'

export type InlineCompletionRequest = {
  requestId: string
  filePath: string
  languageId: string
  /** Text before the cursor, already capped by the renderer. */
  prefix: string
  /** Text after the cursor, already capped by the renderer. */
  suffix: string
  trigger: InlineCompletionTrigger
}

export type InlineCompletionResponse = {
  requestId: string
  /** Null when nothing should be shown: cancelled, empty, or completions are off. */
  text: string | null
  reason?: 'cancelled' | 'empty' | 'off' | 'error'
  error?: string
}

/** Chars sent either side of the cursor: enough for the enclosing function, small enough
 *  that haiku's first token is not what the user waits on. */
export const INLINE_COMPLETION_MAX_PREFIX_CHARS = 4_000
export const INLINE_COMPLETION_MAX_SUFFIX_CHARS = 1_200
/** Monaco models past this are never read for a prompt. */
export const INLINE_COMPLETION_MAX_MODEL_CHARS = 1_000_000

export const INLINE_COMPLETION_CHANNELS = {
  request: 'inlineCompletion:request',
  cancel: 'inlineCompletion:cancel'
} as const

export function getInlineCompletionMode(
  settings: EditorInlineCompletionSettings | null | undefined
): InlineCompletionMode {
  const mode = settings?.editorInlineCompletion
  return mode === 'auto' || mode === 'manual' ? mode : 'off'
}
