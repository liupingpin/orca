// @vitest-environment happy-dom

import type {
  TerminalBoxTableHoverSnapshot,
  TerminalBoxTableHoverTracker
} from '@/lib/pane-manager/terminal-tables/terminal-box-table-hover-tracker'
import type { Terminal } from '@xterm/xterm'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BoxTableExtraction } from '../../../../../shared/terminal/tables/terminal-box-table-extraction'
import { TerminalBoxTableCopyPortals } from './TerminalBoxTableCopyPortals'

type FakeTracker = TerminalBoxTableHoverTracker & {
  publish(snapshot: TerminalBoxTableHoverSnapshot | null): void
  listenerCount(): number
}

const { trackers } = vi.hoisted(() => ({ trackers: new Map<object, FakeTracker>() }))

vi.mock('@/lib/pane-manager/terminal-tables/terminal-box-table-hover-tracker', () => ({
  getTerminalBoxTableHoverTracker: (terminal: Terminal) => trackers.get(terminal) ?? null
}))

// Why: the button's own behaviour is covered by its test; here only placement matters.
vi.mock('./TerminalBoxTableCopyButton', () => ({
  TerminalBoxTableCopyButton: ({ extraction }: { extraction: BoxTableExtraction }) => (
    <button type="button" data-terminal-box-table-copy-button>
      {extraction.fingerprint}
    </button>
  )
}))

const BUTTON_SELECTOR = '[data-terminal-box-table-copy-button]'

function createFakeTracker(): FakeTracker {
  const listeners = new Set<() => void>()
  let snapshot: TerminalBoxTableHoverSnapshot | null = null
  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => snapshot,
    dispose: () => listeners.clear(),
    publish(next) {
      snapshot = next
      for (const listener of listeners) {
        listener()
      }
    },
    listenerCount: () => listeners.size
  }
}

function makeExtraction(fingerprint: string): BoxTableExtraction {
  return {
    range: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 10 },
    table: { header: ['a'], rows: [['1']] },
    fingerprint
  }
}

function makeHost(): HTMLElement {
  const host = document.createElement('div')
  document.body.appendChild(host)
  return host
}

const mountedRoots: Root[] = []

async function renderPortals(panes: readonly { id: number; terminal: Terminal }[]): Promise<Root> {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  mountedRoots.push(root)
  await act(async () => {
    root.render(<TerminalBoxTableCopyPortals panes={panes} />)
  })
  return root
}

describe('TerminalBoxTableCopyPortals', () => {
  afterEach(async () => {
    await act(async () => {
      for (const root of mountedRoots.splice(0)) {
        root.unmount()
      }
    })
    trackers.clear()
    document.body.innerHTML = ''
  })

  it('mounts the button in the hovered host and removes it when hover ends', async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    const terminal = {} as Terminal
    const tracker = createFakeTracker()
    trackers.set(terminal, tracker)
    const host = makeHost()

    await renderPortals([{ id: 1, terminal }])
    expect(document.body.querySelector(BUTTON_SELECTOR)).toBeNull()
    expect(tracker.listenerCount()).toBe(1)

    await act(async () => {
      tracker.publish({ extraction: makeExtraction('fp-a'), element: host })
    })
    expect(host.querySelector(BUTTON_SELECTOR)?.textContent).toBe('fp-a')

    await act(async () => {
      tracker.publish(null)
    })
    expect(document.body.querySelector(BUTTON_SELECTOR)).toBeNull()
  })

  it('follows the snapshot to a new host element', async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    const terminal = {} as Terminal
    const tracker = createFakeTracker()
    trackers.set(terminal, tracker)
    const firstHost = makeHost()
    const secondHost = makeHost()

    await renderPortals([{ id: 1, terminal }])
    await act(async () => {
      tracker.publish({ extraction: makeExtraction('fp-a'), element: firstHost })
    })
    await act(async () => {
      tracker.publish({ extraction: makeExtraction('fp-b'), element: secondHost })
    })

    expect(firstHost.querySelector(BUTTON_SELECTOR)).toBeNull()
    expect(secondHost.querySelector(BUTTON_SELECTOR)?.textContent).toBe('fp-b')
  })

  it('renders nothing for terminals without a tracker', async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    await renderPortals([{ id: 7, terminal: {} as Terminal }])

    expect(document.body.querySelector(BUTTON_SELECTOR)).toBeNull()
  })

  it('unsubscribes on unmount', async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    const terminal = {} as Terminal
    const tracker = createFakeTracker()
    trackers.set(terminal, tracker)

    const root = await renderPortals([{ id: 1, terminal }])
    expect(tracker.listenerCount()).toBe(1)

    await act(async () => {
      root.unmount()
    })
    mountedRoots.splice(0)

    expect(tracker.listenerCount()).toBe(0)
  })
})
