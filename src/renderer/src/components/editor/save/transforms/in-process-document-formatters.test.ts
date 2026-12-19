import { describe, expect, it } from 'vitest'
import { formatJsonDocument, formatYamlDocument } from './in-process-document-formatters'

describe('formatJsonDocument', () => {
  it('rewrites only whitespace: key order, comments, CRLF and the final newline survive', () => {
    const source = '{"10":1,\r\n// note\r\n"2":{"a":[1,2]}}\r\n'
    expect(formatJsonDocument(source, { tabSize: 4, insertSpaces: true })).toBe(
      '{\r\n    "10": 1,\r\n    // note\r\n    "2": {\r\n        "a": [\r\n            1,\r\n            2\r\n        ]\r\n    }\r\n}\r\n'
    )
  })

  it('refuses a document with a syntax error instead of reindenting the fragment', () => {
    expect(() => formatJsonDocument('{"a":', { tabSize: 2, insertSpaces: true })).toThrow()
  })
})

describe('formatYamlDocument', () => {
  it('keeps comments and anchors and the absence of a final newline', () => {
    expect(formatYamlDocument('base: &b\n    x: 1 # keep\nother: *b', 2)).toBe(
      'base: &b\n  x: 1 # keep\nother: *b'
    )
  })
})
