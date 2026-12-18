import { describe, expect, it } from 'vitest'
import { readRipgrepFileEndPath } from './text-search-file-end'
import { createAccumulator, ingestRgJsonLine } from './text-search'

const endRecord = (path: string): string =>
  JSON.stringify({ type: 'end', data: { path: { text: path }, binary_offset: null, stats: {} } })

describe('readRipgrepFileEndPath', () => {
  it('keys an rg end record like the accumulator keys its file', () => {
    const acc = createAccumulator()
    const match = JSON.stringify({
      type: 'match',
      data: {
        path: { text: './src/a.ts' },
        lines: { text: 'needle\n' },
        line_number: 1,
        submatches: [{ start: 0, end: 6 }]
      }
    })
    ingestRgJsonLine(match, '/root', acc, 100)

    const ended = readRipgrepFileEndPath(endRecord('./src/a.ts'), '/root')

    expect(ended).not.toBeNull()
    expect(acc.fileMap.get(ended ?? '')?.relativePath).toBe('src/a.ts')
  })

  it('applies the WSL path translation the matches got', () => {
    expect(
      readRipgrepFileEndPath(endRecord('/home/u/repo/a.ts'), '/home/u/repo', (path) =>
        path.replace('/home/u/repo', '/mnt/repo')
      )
    ).toBe('/mnt/repo/a.ts')
    expect(readRipgrepFileEndPath(endRecord('C:\\a.ts'), '/root', () => null)).toBeNull()
  })

  it('ignores every other rg record and malformed input', () => {
    expect(readRipgrepFileEndPath('{"type":"begin","data":{"path":{"text":"a"}}}', '/r')).toBeNull()
    expect(readRipgrepFileEndPath('{"type":"summary","data":{}}', '/r')).toBeNull()
    expect(readRipgrepFileEndPath('{"type":"end",', '/r')).toBeNull()
    expect(
      readRipgrepFileEndPath('{"type":"end","data":{"path":{"bytes":"YQ=="}}}', '/r')
    ).toBeNull()
  })

  it('leaves the accumulator untouched for end records', () => {
    const acc = createAccumulator()
    expect(ingestRgJsonLine(endRecord('/root/a.ts'), '/root', acc, 100)).toBe('continue')
    expect(acc.fileMap.size).toBe(0)
  })
})
