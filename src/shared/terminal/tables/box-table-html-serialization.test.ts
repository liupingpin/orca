import { describe, expect, it } from 'vitest'
import { serializeBoxTableToHtml } from './box-table-html-serialization'

describe('serializeBoxTableToHtml', () => {
  it('renders a thead/tbody table without styling', () => {
    expect(
      serializeBoxTableToHtml({
        header: ['工具', '做什么'],
        rows: [
          ['01 探针', '推 Lua 到设备'],
          ['02 体检', '拉帧率']
        ]
      })
    ).toBe(
      '<table><thead><tr><th>工具</th><th>做什么</th></tr></thead>' +
        '<tbody><tr><td>01 探针</td><td>推 Lua 到设备</td></tr>' +
        '<tr><td>02 体检</td><td>拉帧率</td></tr></tbody></table>'
    )
  })

  it('escapes markup-significant characters in cells', () => {
    expect(
      serializeBoxTableToHtml({ header: ['<b>', 'a & b'], rows: [['"quoted"', "it's"]] })
    ).toBe(
      '<table><thead><tr><th>&lt;b&gt;</th><th>a &amp; b</th></tr></thead>' +
        '<tbody><tr><td>&quot;quoted&quot;</td><td>it&#39;s</td></tr></tbody></table>'
    )
  })

  it('emits empty cells and pads short rows to the widest row', () => {
    expect(
      serializeBoxTableToHtml({
        header: ['a'],
        rows: [
          ['1', '2'],
          ['', '']
        ]
      })
    ).toBe(
      '<table><thead><tr><th>a</th><th></th></tr></thead>' +
        '<tbody><tr><td>1</td><td>2</td></tr><tr><td></td><td></td></tr></tbody></table>'
    )
  })

  it('renders a header-only table with an empty tbody', () => {
    expect(serializeBoxTableToHtml({ header: ['a', 'b'], rows: [] })).toBe(
      '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody></tbody></table>'
    )
  })
})
