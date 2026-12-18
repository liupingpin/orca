import { describe, expect, it, vi } from 'vitest'
import type { BoxTableBufferSource, BoxTableExtraction } from './terminal-box-table-extraction'
import {
  extractTerminalBoxTable,
  isTerminalBoxTableRowStart
} from './terminal-box-table-extraction'
import {
  extractTerminalPipeTable,
  isTerminalPipeTableRowStart
} from './terminal-pipe-table-extraction'
import {
  extractTerminalRuleTable,
  isTerminalRuleTableHoverCandidate
} from './terminal-rule-table-extraction'
import { extractTerminalTable, isTerminalTableHoverCandidate } from './terminal-table-extraction'

vi.mock('./terminal-box-table-extraction', () => ({
  extractTerminalBoxTable: vi.fn(),
  isTerminalBoxTableRowStart: vi.fn()
}))
vi.mock('./terminal-pipe-table-extraction', () => ({
  extractTerminalPipeTable: vi.fn(),
  isTerminalPipeTableRowStart: vi.fn()
}))
vi.mock('./terminal-rule-table-extraction', () => ({
  extractTerminalRuleTable: vi.fn(),
  isTerminalRuleTableHoverCandidate: vi.fn()
}))

const boxMock = vi.mocked(extractTerminalBoxTable)
const pipeMock = vi.mocked(extractTerminalPipeTable)
const ruleMock = vi.mocked(extractTerminalRuleTable)
const boxGate = vi.mocked(isTerminalBoxTableRowStart)
const pipeGate = vi.mocked(isTerminalPipeTableRowStart)
const ruleGate = vi.mocked(isTerminalRuleTableHoverCandidate)

const buffer = { getLine: () => undefined } satisfies BoxTableBufferSource

function extraction(startRow: number, endRow: number): BoxTableExtraction {
  return {
    range: { startRow, endRow, startColumn: 2, endColumn: 20 },
    table: { header: ['a', 'b'], rows: [['1', '2']] },
    fingerprint: `2:20\nab`
  }
}

describe('extractTerminalTable', () => {
  it('prefers the box extractor and skips the rest once it matches', () => {
    boxMock.mockReturnValue(extraction(0, 4))
    pipeMock.mockReturnValue(null)
    ruleMock.mockReturnValue(null)

    expect(extractTerminalTable(buffer, 2)?.range.startRow).toBe(0)
    expect(pipeMock).not.toHaveBeenCalled()
    expect(ruleMock).not.toHaveBeenCalled()
  })

  it.each([
    ['pipe', () => pipeMock.mockReturnValue(extraction(1, 3))],
    ['rule', () => ruleMock.mockReturnValue(extraction(1, 3))]
  ])('falls through to the %s extractor', (_name, arrange) => {
    boxMock.mockReturnValue(null)
    pipeMock.mockReturnValue(null)
    ruleMock.mockReturnValue(null)
    arrange()

    expect(extractTerminalTable(buffer, 2)?.range).toEqual({
      startRow: 1,
      endRow: 3,
      startColumn: 2,
      endColumn: 20
    })
  })

  it('drops a match that does not cover the hovered row', () => {
    boxMock.mockReturnValue(null)
    pipeMock.mockReturnValue(null)
    // Why: the rule extractor reaches past its table so a text row finds the rules.
    ruleMock.mockReturnValue(extraction(4, 8))

    expect(extractTerminalTable(buffer, 2)).toBeNull()
    expect(extractTerminalTable(buffer, 9)).toBeNull()
    expect(extractTerminalTable(buffer, 4)).not.toBeNull()
    expect(extractTerminalTable(buffer, 8)).not.toBeNull()
  })

  it('returns null when no extractor matches', () => {
    boxMock.mockReturnValue(null)
    pipeMock.mockReturnValue(null)
    ruleMock.mockReturnValue(null)

    expect(extractTerminalTable(buffer, 2)).toBeNull()
  })
})

describe('isTerminalTableHoverCandidate', () => {
  it.each([
    ['box', true, false, false],
    ['pipe', false, true, false],
    ['rule', false, false, true],
    ['none', false, false, false]
  ])('reports the %s gate', (name, box, pipe, rule) => {
    boxGate.mockReturnValue(box)
    pipeGate.mockReturnValue(pipe)
    ruleGate.mockReturnValue(rule)

    expect(isTerminalTableHoverCandidate(buffer, 3, 'text')).toBe(name !== 'none')
  })

  it('passes the hovered row to the rule gate and the line text to the others', () => {
    boxGate.mockReturnValue(false)
    pipeGate.mockReturnValue(false)
    ruleGate.mockReturnValue(false)

    isTerminalTableHoverCandidate(buffer, 7, '│ a │')

    expect(boxGate).toHaveBeenCalledWith('│ a │')
    expect(pipeGate).toHaveBeenCalledWith('│ a │')
    expect(ruleGate).toHaveBeenCalledWith(buffer, 7)
  })
})
