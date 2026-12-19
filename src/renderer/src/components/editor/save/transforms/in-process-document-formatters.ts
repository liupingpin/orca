/** Formatters that need no language server or binary on PATH, so they work on every host. */
import { applyEdits, format, parse, type ParseError } from 'jsonc-parser'
import { parseDocument } from 'yaml'

export type InProcessFormatterKind = 'json' | 'yaml'

export type DocumentIndentation = { tabSize: number; insertSpaces: boolean }

export function inProcessFormatterFor(filePath: string): InProcessFormatterKind | null {
  const name = filePath.toLowerCase()
  if (/\.(json|jsonc|json5)$/.test(name) || name.endsWith('.code-workspace')) {
    return 'json'
  }
  return /\.ya?ml$/.test(name) ? 'yaml' : null
}

export function formatInProcessDocument(
  kind: InProcessFormatterKind,
  content: string,
  indentation: DocumentIndentation
): string {
  return kind === 'json'
    ? formatJsonDocument(content, indentation)
    : formatYamlDocument(content, indentation.tabSize)
}

/**
 * Why jsonc-parser and not JSON.parse + stringify: the round trip reorders integer-like keys and
 * drops comments, silently corrupting id-keyed config tables. This only rewrites whitespace.
 */
export function formatJsonDocument(content: string, indentation: DocumentIndentation): string {
  // Why parse first: `format` never fails and would happily reindent a half-typed fragment.
  const errors: ParseError[] = []
  parse(content, errors, { allowTrailingComma: true, disallowComments: false })
  if (errors.length > 0) {
    throw new Error(`JSON syntax error at offset ${errors[0].offset}`)
  }
  const edits = format(content, undefined, {
    tabSize: indentation.tabSize,
    insertSpaces: indentation.insertSpaces,
    eol: detectEol(content),
    // A formatter has no business deciding whether the file ends with a newline.
    insertFinalNewline: content.endsWith('\n')
  })
  return applyEdits(content, edits)
}

/**
 * Round-trips through the YAML document model, which keeps comments, anchors and aliases. It
 * does normalize quoting and indentation, so it changes more of a file than the JSON formatter.
 */
export function formatYamlDocument(content: string, tabSize: number): string {
  const document = parseDocument(content)
  if (document.errors.length > 0) {
    throw new Error(document.errors[0].message)
  }
  const formatted = document.toString({
    indent: Math.max(1, tabSize),
    lineWidth: 0,
    // Why: `yaml` otherwise folds long plain scalars, which reads as a content change.
    minContentWidth: 0
  })
  const normalized = detectEol(content) === '\r\n' ? formatted.replace(/\n/g, '\r\n') : formatted
  return content.endsWith('\n') ? normalized : normalized.replace(/\r?\n$/, '')
}

/** For a document with no editor model to ask: the first indented line decides. */
export function detectDocumentIndentation(content: string): DocumentIndentation {
  const indent = /^([ \t]+)\S/m.exec(content)?.[1]
  if (indent?.startsWith('\t')) {
    return { tabSize: 4, insertSpaces: false }
  }
  return { tabSize: indent ? Math.min(indent.length, 8) : 2, insertSpaces: true }
}

function detectEol(content: string): '\n' | '\r\n' {
  return content.includes('\r\n') ? '\r\n' : '\n'
}
