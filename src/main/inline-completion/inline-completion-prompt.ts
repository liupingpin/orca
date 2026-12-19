import type { InlineCompletionRequest } from '../../shared/editor/inline-completion/inline-completion-types'

/** Fixed so a worker can be spawned before any file is known. */
export const INLINE_COMPLETION_SYSTEM_PROMPT = [
  'You are an inline code completion engine running inside a code editor.',
  'The user message gives a file path, its language, and the file text with a <CURSOR> marker.',
  'Reply with ONLY the text to insert at <CURSOR>.',
  'Rules:',
  '- No explanations, no markdown code fences, no <CURSOR> marker in the reply.',
  '- Never repeat text that is already before the cursor, and never repeat text after it.',
  '- Match the surrounding language, style, naming and indentation exactly.',
  '- If the cursor is inside an empty function or method body, implement that body.',
  '- If the cursor is on a comment line, complete the comment so it describes the code that follows the cursor; keep the same comment syntax.',
  '- Keep it short: finish the current construct, do not write unrelated code.',
  '- If nothing sensible can be added, reply with an empty message.'
].join('\n')

export type CompletionIntent = 'comment' | 'code'

const COMMENT_LINE_START = /^\s*(\/\/+|#+|--|\/\*+|\*+|"""|''')/
const MAX_COMPLETION_LINES = 60

export function detectCompletionIntent(prefix: string): CompletionIntent {
  return COMMENT_LINE_START.test(currentLine(prefix)) ? 'comment' : 'code'
}

export function buildInlineCompletionUserPrompt(
  request: Pick<InlineCompletionRequest, 'filePath' | 'languageId' | 'prefix' | 'suffix'>
): string {
  const intent = detectCompletionIntent(request.prefix)
  return [
    `File: ${request.filePath}`,
    `Language: ${request.languageId}`,
    intent === 'comment'
      ? 'Task: complete the comment at the cursor so it describes the code that follows.'
      : 'Task: complete the code at the cursor.',
    '<file>',
    `${request.prefix}<CURSOR>${request.suffix}`,
    '</file>'
  ].join('\n')
}

/** The model's reply, cut down to what can be inserted at the cursor verbatim. */
export function postProcessCompletion(
  raw: string,
  context: Pick<InlineCompletionRequest, 'prefix' | 'suffix'>
): string {
  let text = stripCodeFences(raw).replaceAll('<CURSOR>', '')
  text = stripEchoedCurrentLine(text, currentLine(context.prefix))
  text = stripOverlapWithSuffix(text, context.suffix)
  text = text.replace(/\s+$/u, '')
  if (text.trim().length === 0) {
    return ''
  }
  const lines = text.split('\n')
  return lines.length > MAX_COMPLETION_LINES
    ? lines.slice(0, MAX_COMPLETION_LINES).join('\n')
    : text
}

function currentLine(prefix: string): string {
  return prefix.slice(prefix.lastIndexOf('\n') + 1)
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.replace(/^\s*\n/u, '')
  const fence = /^\s*```[^\n]*\n([\s\S]*?)\n?\s*```\s*$/u.exec(trimmed)
  return fence ? fence[1] : raw
}

// Haiku often restates the line it is finishing; Monaco would then show it twice.
function stripEchoedCurrentLine(text: string, lineBeforeCursor: string): string {
  const typed = lineBeforeCursor.trimStart()
  if (typed.length === 0) {
    return text
  }
  if (text.startsWith(lineBeforeCursor)) {
    return text.slice(lineBeforeCursor.length)
  }
  const leadingWhitespace = /^\s*/u.exec(text)?.[0] ?? ''
  const rest = text.slice(leadingWhitespace.length)
  return rest.startsWith(typed) && leadingWhitespace.includes('\n') === false
    ? rest.slice(typed.length)
    : text
}

// A closing brace the file already has must not be inserted a second time.
function stripOverlapWithSuffix(text: string, suffix: string): string {
  const suffixLines = suffix
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  const lines = text.replace(/\s+$/u, '').split('\n')
  let suffixIndex = 0
  while (lines.length > 0 && suffixIndex < suffixLines.length) {
    const last = (lines.at(-1) ?? '').trim()
    if (last.length === 0) {
      lines.pop()
      continue
    }
    if (last !== suffixLines[suffixIndex]) {
      break
    }
    lines.pop()
    suffixIndex += 1
  }
  return suffixIndex === 0 ? text : lines.join('\n')
}
