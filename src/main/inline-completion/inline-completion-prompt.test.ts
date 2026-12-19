import { describe, expect, it } from 'vitest'
import {
  buildInlineCompletionUserPrompt,
  detectCompletionIntent,
  postProcessCompletion
} from './inline-completion-prompt'

describe('detectCompletionIntent', () => {
  it('treats a cursor on a comment line as a comment completion', () => {
    expect(detectCompletionIntent('func Add(a, b int) int {\n\t// ')).toBe('comment')
    expect(detectCompletionIntent('x = 1\n# ')).toBe('comment')
    expect(detectCompletionIntent('/**\n * ')).toBe('comment')
  })

  it('treats code lines as code', () => {
    expect(detectCompletionIntent('func Add(a, b int) int {\n')).toBe('code')
    expect(detectCompletionIntent('const url = "http://x" // ')).toBe('code')
  })
})

describe('buildInlineCompletionUserPrompt', () => {
  it('places the cursor marker between prefix and suffix', () => {
    const prompt = buildInlineCompletionUserPrompt({
      filePath: '/w/a.go',
      languageId: 'go',
      prefix: 'func Add(a, b int) int {\n',
      suffix: '\n}\n'
    })
    expect(prompt).toContain('File: /w/a.go')
    expect(prompt).toContain('Language: go')
    expect(prompt).toContain('func Add(a, b int) int {\n<CURSOR>\n}\n')
    expect(prompt).toContain('Task: complete the code at the cursor.')
  })

  it('asks for a comment when the cursor is on one', () => {
    const prompt = buildInlineCompletionUserPrompt({
      filePath: 'a.ts',
      languageId: 'typescript',
      prefix: '// ',
      suffix: '\nexport function f() {}'
    })
    expect(prompt).toContain('complete the comment')
  })
})

describe('postProcessCompletion', () => {
  const context = { prefix: 'func Add(a, b int) int {\n\t', suffix: '\n}\n' }

  it('strips markdown fences', () => {
    expect(postProcessCompletion('```go\nreturn a + b\n```', context)).toBe('return a + b')
  })

  it('drops a closing brace the suffix already has', () => {
    expect(postProcessCompletion('return a + b\n}\n', context)).toBe('return a + b')
  })

  it('drops the current line when the model echoes it', () => {
    expect(postProcessCompletion('\treturn a + b', { prefix: 'x\n\treturn', suffix: '' })).toBe(
      ' a + b'
    )
    expect(postProcessCompletion('return a + b', { prefix: 'x\n\treturn', suffix: '' })).toBe(
      ' a + b'
    )
  })

  it('returns an empty string for whitespace-only replies', () => {
    expect(postProcessCompletion('\n  \n', context)).toBe('')
    expect(postProcessCompletion('<CURSOR>', context)).toBe('')
  })

  it('keeps multi-line bodies but trims trailing whitespace', () => {
    expect(postProcessCompletion('if a > b {\n\treturn a\n}\nreturn b\n\n', context)).toBe(
      'if a > b {\n\treturn a\n}\nreturn b'
    )
  })

  it('caps very long replies', () => {
    const long = Array.from({ length: 100 }, (_, i) => `line${i}`).join('\n')
    expect(postProcessCompletion(long, { prefix: '', suffix: '' }).split('\n')).toHaveLength(60)
  })
})
