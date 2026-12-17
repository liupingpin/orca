// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { BoxTableExtraction } from '../../../../../shared/terminal/tables/terminal-box-table-extraction'
import { TerminalBoxTableCopyButton } from './TerminalBoxTableCopyButton'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/i18n/i18n', () => ({
  translate: (_key: string, fallback: string) => fallback
}))
vi.mock('../../../../../shared/terminal/tables/box-table-markdown-serialization', () => ({
  serializeBoxTableToMarkdown: (table: { header: string[] }) => `md:${table.header.join('|')}`
}))
vi.mock('../../../../../shared/terminal/tables/box-table-html-serialization', () => ({
  serializeBoxTableToHtml: (table: { header: string[] }) =>
    `<table>${table.header.join(',')}</table>`
}))

const writeRichClipboardText = vi.fn<(payload: { text: string; html: string }) => Promise<void>>()

const extraction: BoxTableExtraction = {
  range: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 20 },
  table: { header: ['Name', 'Size'], rows: [['a.txt', '1 KB']] },
  fingerprint: 'fp-1'
}

beforeEach(() => {
  writeRichClipboardText.mockReset().mockResolvedValue(undefined)
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
  Object.assign(window, { api: { ui: { writeRichClipboardText } } })
})

afterEach(cleanup)

function renderButton(): void {
  render(
    <TooltipProvider>
      <TerminalBoxTableCopyButton extraction={extraction} />
    </TooltipProvider>
  )
}

describe('TerminalBoxTableCopyButton', () => {
  it('writes markdown and html together and reports success', async () => {
    renderButton()

    fireEvent.click(screen.getByRole('button', { name: 'Copy table' }))

    await waitFor(() =>
      expect(writeRichClipboardText).toHaveBeenCalledWith({
        text: 'md:Name|Size',
        html: '<table>Name,Size</table>'
      })
    )
    const copied = await screen.findByRole('button', { name: 'Copied' })
    // The success tint lives on the icon, so the button's hover color cannot paint over it.
    expect(copied.querySelector('svg')?.classList.contains('text-status-success')).toBe(true)
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Table copied'))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('reports a rejected write without claiming success', async () => {
    writeRichClipboardText.mockRejectedValueOnce(new Error('denied'))
    renderButton()

    fireEvent.click(screen.getByRole('button', { name: 'Copy table' }))

    expect(await screen.findByRole('button', { name: "Couldn't copy" })).toBeDefined()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Unable to copy table'))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('exposes the e2e hook attribute', () => {
    renderButton()

    expect(screen.getByRole('button').hasAttribute('data-terminal-box-table-copy-button')).toBe(
      true
    )
  })
})
