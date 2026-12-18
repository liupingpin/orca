const SHELL_LANGUAGES = new Set([
  'bash',
  'sh',
  'shell',
  'zsh',
  'fish',
  'powershell',
  'pwsh',
  'ps1',
  'ps'
])

const LINE_BREAK_RE = /\r\n|\r|\n/
const CONTINUATION_SUFFIX_RE = /(?:\\|`)$/
// A next line that continues this one: joined with a space, since `; ` there is a syntax error.
const OPEN_SUFFIX_RE = /(?:\||&&|\|\||,|\(|\{|;|\b(?:then|do|else|in))$/
// Heredocs and here-strings keep their newlines meaningful, so they cannot become one line.
const MULTILINE_LITERAL_RE = /(?<!<)<<(?!<)|@['"]$/

/** The one shell line a fenced shell block runs as, or null when it is not a runnable shell block. */
export function codeBlockShellCommand(language: string | undefined, code: string): string | null {
  if (!language || !SHELL_LANGUAGES.has(language.trim().toLowerCase())) {
    return null
  }
  const lines = code
    .split(LINE_BREAK_RE)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
  if (lines.length === 0 || lines.some((line) => MULTILINE_LITERAL_RE.test(line))) {
    return null
  }
  let command = ''
  let separator = ''
  for (const line of lines) {
    const continued = CONTINUATION_SUFFIX_RE.test(line)
    const text = continued ? line.slice(0, -1).trimEnd() : line
    command += separator + text
    separator = continued || OPEN_SUFFIX_RE.test(text) ? ' ' : '; '
  }
  return command.trim() || null
}
