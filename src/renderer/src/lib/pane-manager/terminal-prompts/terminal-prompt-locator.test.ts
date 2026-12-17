import { describe, expect, it } from 'vitest'
import { AGENT_STATUS_MAX_FIELD_LENGTH } from '../../../../../shared/agent-status/contracts/agent-status-field-normalization'
import {
  buildPromptNeedle,
  createPromptRowReader,
  normalizePromptText,
  PROMPT_NEEDLE_CHARS,
  type PromptLocatorBuffer
} from './terminal-prompt-locator'
import { createFakePromptTerminal, type PromptLineSpec } from './terminal-prompt-index-test-harness'

function makeBuffer(lines: PromptLineSpec[]): PromptLocatorBuffer {
  return createFakePromptTerminal(lines).terminal.buffer.active
}

describe('normalizePromptText', () => {
  it('folds the prompt to one trimmed line', () => {
    expect(normalizePromptText('\n\n  帮我   分析\t项目结构  \n第二行')).toBe(
      '帮我 分析 项目结构 第二行'
    )
  })

  it('caps the text like the agent status prompt field, in characters', () => {
    expect(normalizePromptText('一'.repeat(AGENT_STATUS_MAX_FIELD_LENGTH + 5))).toHaveLength(
      AGENT_STATUS_MAX_FIELD_LENGTH
    )
  })
})

describe('buildPromptNeedle', () => {
  it('drops all whitespace and keeps the head of the prompt', () => {
    expect(buildPromptNeedle('帮我 分析 项目结构')).toBe('帮我分析项目结构')
    expect(buildPromptNeedle('一二 三'.repeat(40))).toHaveLength(PROMPT_NEEDLE_CHARS)
  })

  it('is empty for a blank prompt', () => {
    expect(buildPromptNeedle('   ')).toBe('')
  })
})

describe('createPromptRowReader', () => {
  it('matches a row that carries the prompt head, ignoring frame padding', () => {
    const reader = createPromptRowReader(makeBuffer(['│ >   帮我    分析项目   │', '⏺ reply']), 1)
    expect(reader.matches(0, buildPromptNeedle('帮我 分析项目'))).toBe(true)
    expect(reader.matches(1, buildPromptNeedle('帮我 分析项目'))).toBe(false)
  })

  it('matches a prompt that spilled over soft-wrapped rows', () => {
    const reader = createPromptRowReader(
      makeBuffer([
        '> 这是一个很长的提问，被终端软换行',
        { text: '切成了两行，头部跨越了行边界', wrapped: true },
        '⏺ reply'
      ]),
      2
    )
    expect(reader.matches(0, buildPromptNeedle('这是一个很长的提问，被终端软换行切成了两行'))).toBe(
      true
    )
  })

  it('matches a prompt the TUI printed on several hard-broken rows', () => {
    // Why: the hook folds a multi-line prompt to one line; Claude Code prints it line by line.
    const reader = createPromptRowReader(makeBuffer(['❯ 第一行', '  第二行的内容', '⏺ 答复']), 2)
    expect(reader.matches(0, buildPromptNeedle('第一行 第二行的内容'))).toBe(true)
  })

  it('only matches the row where the prompt starts', () => {
    const reader = createPromptRowReader(makeBuffer(['⏺ reply', '❯ 请只回复：收到', '● 收到']), 2)
    const needle = buildPromptNeedle('请只回复：收到')
    expect(reader.matches(0, needle)).toBe(false)
    expect(reader.matches(1, needle)).toBe(true)
    expect(reader.matches(2, needle)).toBe(false)
  })

  it('never reads past the last transcript row', () => {
    const reader = createPromptRowReader(makeBuffer(['❯ 第一行', '  第二行']), 0)
    expect(reader.matches(0, buildPromptNeedle('第一行 第二行'))).toBe(false)
    expect(reader.matches(5, buildPromptNeedle('第一行'))).toBe(false)
  })

  it('rejects an empty needle', () => {
    const reader = createPromptRowReader(makeBuffer(['> anything']), 0)
    expect(reader.matches(0, '')).toBe(false)
  })

  it('reads a prompt off a row that opens with an agent glyph', () => {
    const reader = createPromptRowReader(
      makeBuffer([
        '⏺ reply',
        '> first question',
        { text: 'wrapped tail of the first question', wrapped: true },
        '❯ second question',
        '›  third question',
        '>',
        '> '
      ]),
      6
    )
    expect(reader.glyphPrompt(0)).toBeNull()
    expect(reader.glyphPrompt(1)).toBe('first question wrapped tail of the first question')
    expect(reader.glyphPrompt(3)).toBe('second question')
    expect(reader.glyphPrompt(4)).toBe('third question')
    expect(reader.glyphPrompt(5)).toBeNull()
    expect(reader.glyphPrompt(6)).toBeNull()
  })

  it('does not treat box-drawing frame rows or shell prompts as agent prompts', () => {
    const reader = createPromptRowReader(
      makeBuffer(['│ > typed but not sent │', '$ git status', '# heading', '» quoted']),
      3
    )
    expect([0, 1, 2, 3].map((y) => reader.glyphPrompt(y))).toEqual([null, null, null, 'quoted'])
  })
})
