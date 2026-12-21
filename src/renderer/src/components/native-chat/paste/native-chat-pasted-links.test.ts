// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { withPastedLinks } from './native-chat-pasted-links'

it('keeps each link on its own occurrence of a repeated label', () => {
  expect(
    withPastedLinks(
      '请看文档或 文档',
      '请看<a href="https://example.org/a">文档</a>或 <a href="https://example.org/b">文档</a>'
    )
  ).toBe('请看[文档](https://example.org/a)或 [文档](https://example.org/b)')
  expect(
    withPastedLinks(
      'Read docs then docs',
      'Read docs then <a href="https://example.org/new">docs</a>'
    )
  ).toBe('Read docs then [docs](https://example.org/new)')
})

it('accounts for list markers and hidden text when locating repeated labels', () => {
  expect(
    withPastedLinks(
      '1. Read docs\n2. docs',
      '<ol><li>Read docs</li><li><a href="https://example.org/new">docs</a></li></ol>'
    )
  ).toBe('1. Read docs\n2. [docs](https://example.org/new)')
  expect(
    withPastedLinks(
      'Read docs then docs',
      '<span style="display:none">Copy</span>Read docs then <a href="https://example.org/new">docs</a>'
    )
  ).toBe('Read docs then [docs](https://example.org/new)')
})

it('falls back to the first whole-word match when the clipboard formats disagree', () => {
  expect(
    withPastedLinks(
      'Read docs then docs',
      '<button>Copy</button>Read docs then <a href="https://example.org/new">docs</a>'
    )
  ).toBe('Read [docs](https://example.org/new) then docs')
})

it('keeps exact offsets when the formats only disagree after the last link', () => {
  expect(
    withPastedLinks(
      'Read docs then docs',
      'Read docs then <a href="https://example.org/new">docs</a><button>Copy</button>'
    )
  ).toBe('Read docs then [docs](https://example.org/new)')
})

const STORY = 'https://project.feishu.cn/space/story/detail/100'

/** The shape Feishu docs put on the clipboard for one copied table cell. */
function feishuCellHtml(label: string, href: string): string {
  return [
    '<html><body><!--StartFragment--><meta charset="utf-8">',
    '<div data-page-id="page" data-lark-html-role="root"><div>',
    '<table class="ace-table"><tbody><tr><td>',
    `<div class="ace-line"><a data-lark-is-custom="true" href="${href}">${label}</a></div>`,
    '</td></tr></tbody></table></div></div>',
    '<!--EndFragment--></body></html>'
  ].join('')
}

describe('withPastedLinks', () => {
  it('turns a Feishu cell link into Markdown', () => {
    expect(
      withPastedLinks('CL 339704 宝箱特效\n', feishuCellHtml('CL 339704 宝箱特效', STORY))
    ).toBe(`[CL 339704 宝箱特效](${STORY})\n`)
  })

  it('refuses a label that sits inside a longer word', () => {
    expect(withPastedLinks('rerun it', '<a href="https://a.dev/run">run</a>')).toBe('rerun it')
  })

  it('leaves links inside code untouched so pasted code stays runnable', () => {
    expect(
      withPastedLinks(
        'call fetchUser(id)',
        '<pre><code>call <a href="https://a.dev/api">fetchUser</a>(id)</code></pre>'
      )
    ).toBe('call fetchUser(id)')
  })

  it('skips labels longer than 4096 characters', () => {
    const label = 'x'.repeat(4097)
    expect(withPastedLinks(label, `<a href="https://a.dev">${label}</a>`)).toBe(label)
  })

  it('keeps addresses and unsupported schemes literal', () => {
    expect(withPastedLinks('https://a.dev', '<a href="https://a.dev">https://a.dev</a>')).toBe(
      'https://a.dev'
    )
    expect(withPastedLinks('run here', '<a href="javascript:alert(1)">here</a>')).toBe('run here')
    expect(withPastedLinks('a\tb', '<table><tr><td>a</td><td>b</td></tr></table>')).toBe('a\tb')
  })
})
