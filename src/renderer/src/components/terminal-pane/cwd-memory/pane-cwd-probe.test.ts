import { afterEach, describe, expect, it, vi } from 'vitest'
import { PANE_CWD_PROBE_TIMEOUT_MS, probePaneCwd } from './pane-cwd-probe'
import type { PaneCwdMap } from '../layout/split/resolve-split-cwd'
import type { PaneCwdLocalityTransport } from './pane-cwd-locality'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'

function seeded(cwd: string, confirmed = false): PaneCwdMap {
  return new Map([[1, { cwd, confirmed }]])
}

function localTransport(ptyId: string | null = 'pty-1'): PaneCwdLocalityTransport {
  return { getPtyId: () => ptyId, getConnectionId: () => null, getExecutionHostId: () => 'local' }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('probePaneCwd', () => {
  it('backfills the tracked cwd for a shell that never emits OSC 7', async () => {
    const paneCwdMap = seeded('/repo/app')
    const getCwd = vi.fn().mockResolvedValue('/repo/app/packages/web\n')

    const changed = await probePaneCwd({
      paneCwdMap,
      paneId: 1,
      transport: localTransport(),
      getCwd
    })

    expect(changed).toBe(true)
    expect(getCwd).toHaveBeenCalledWith('pty-1')
    expect(paneCwdMap.get(1)).toEqual({ cwd: '/repo/app/packages/web', confirmed: false })
  })

  it('leaves an OSC 7 confirmed cwd alone without asking the provider', async () => {
    const paneCwdMap = seeded('/repo/app/packages/web', true)
    const getCwd = vi.fn().mockResolvedValue('/stale')

    await probePaneCwd({ paneCwdMap, paneId: 1, transport: localTransport(), getCwd })

    expect(getCwd).not.toHaveBeenCalled()
    expect(paneCwdMap.get(1)).toEqual({ cwd: '/repo/app/packages/web', confirmed: true })
  })

  it.each([
    ['a remote-runtime pane', { getPtyId: () => 'remote:env-1@@terminal-1' }],
    ['an SSH pane', { getPtyId: () => 'pty-1', getConnectionId: () => 'ssh-target-1' }],
    [
      'a pane on another execution host',
      { getPtyId: () => 'pty-1', getExecutionHostId: (): ExecutionHostId => 'ssh:target-1' }
    ],
    ['an unbound pane', { getPtyId: () => null }]
  ])('skips %s', async (_name, transport: PaneCwdLocalityTransport) => {
    const paneCwdMap = seeded('/repo/app')
    const getCwd = vi.fn().mockResolvedValue('/local/path')

    await probePaneCwd({ paneCwdMap, paneId: 1, transport, getCwd })

    expect(getCwd).not.toHaveBeenCalled()
    expect(paneCwdMap.get(1)).toEqual({ cwd: '/repo/app', confirmed: false })
  })

  it('does not resurrect an entry for a pane closed while the probe was in flight', async () => {
    const paneCwdMap = seeded('/repo/app')
    const getCwd = vi.fn().mockImplementation(async () => {
      paneCwdMap.delete(1)
      return '/repo/app/packages/web'
    })

    await probePaneCwd({ paneCwdMap, paneId: 1, transport: localTransport(), getCwd })

    expect(paneCwdMap.has(1)).toBe(false)
  })

  it('discards the read when OSC 7 reports a cwd while the probe is in flight', async () => {
    const paneCwdMap = seeded('/repo/app')
    const getCwd = vi.fn().mockImplementation(async () => {
      // A replayed OSC 7 is unconfirmed but still newer than this read.
      paneCwdMap.set(1, { cwd: '/repo/app/docs', confirmed: false })
      return '/repo/app/packages/web'
    })

    const changed = await probePaneCwd({
      paneCwdMap,
      paneId: 1,
      transport: localTransport(),
      getCwd
    })

    expect(changed).toBe(false)
    expect(paneCwdMap.get(1)).toEqual({ cwd: '/repo/app/docs', confirmed: false })
  })

  it('keeps the prior cwd when the provider fails, answers blank (Windows) or times out', async () => {
    vi.useFakeTimers()
    const paneCwdMap = seeded('/repo/app')
    const transport = localTransport()

    await probePaneCwd({
      paneCwdMap,
      paneId: 1,
      transport,
      getCwd: vi.fn().mockRejectedValue(new Error('no such pty'))
    })
    await probePaneCwd({ paneCwdMap, paneId: 1, transport, getCwd: vi.fn().mockResolvedValue('') })
    const slow = probePaneCwd({
      paneCwdMap,
      paneId: 1,
      transport,
      getCwd: () => new Promise<string>(() => {})
    })
    await vi.advanceTimersByTimeAsync(PANE_CWD_PROBE_TIMEOUT_MS)

    expect(await slow).toBe(false)
    expect(paneCwdMap.get(1)).toEqual({ cwd: '/repo/app', confirmed: false })
  })

  it('keeps a deferred split fence while refreshing its cwd', async () => {
    const pendingCwd = Promise.resolve('/repo/app')
    const paneCwdMap: PaneCwdMap = new Map([
      [1, { cwd: '/repo/app', confirmed: false, deferredSplitSpawn: true, pendingCwd }]
    ])

    await probePaneCwd({
      paneCwdMap,
      paneId: 1,
      transport: localTransport(),
      getCwd: vi.fn().mockResolvedValue('/repo/app/src')
    })

    expect(paneCwdMap.get(1)).toEqual({
      cwd: '/repo/app/src',
      confirmed: false,
      deferredSplitSpawn: true,
      pendingCwd
    })
  })
})
