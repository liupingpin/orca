import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { TerminalLayoutSnapshot } from '../../../../../shared/workspace-layout/terminal-tab-types'
import { resolvePaneSpawnCwd } from './restored-pane-spawn-cwd'

const ownership = vi.hoisted((): { executionHostId: string; connectionId: string | null } => ({
  executionHostId: 'local',
  connectionId: null
}))

vi.mock('@/store/index', () => ({ useAppStore: { getState: () => ({}) } }))
vi.mock('@/lib/workspace/ownership/connection-context', () => ({
  getConnectionId: () => ownership.connectionId
}))
vi.mock('@/lib/workspace/ownership/worktree-runtime-owner', () => ({
  getExecutionHostIdForWorktree: () => ownership.executionHostId
}))

const LEAF = '11111111-1111-4111-8111-111111111111'
const SAVED: TerminalLayoutSnapshot = {
  root: { type: 'leaf', leafId: LEAF },
  activeLeafId: LEAF,
  expandedLeafId: null,
  cwdsByLeafId: { [LEAF]: '/repo/app/packages/web' }
}

function resolve(args: {
  layout?: TerminalLayoutSnapshot
  spawnHints?: { cwd?: string; cwdPromise?: Promise<string> }
}): string | undefined {
  return resolvePaneSpawnCwd({
    layout: args.layout ?? SAVED,
    leafId: LEAF,
    worktreeId: 'repo-1::/repo/app',
    spawnHints: args.spawnHints
  })
}

function setHost(executionHostId: ExecutionHostId, connectionId: string | null): void {
  ownership.executionHostId = executionHostId
  ownership.connectionId = connectionId
}

beforeEach(() => {
  setHost('local', null)
})

// Priority: split inheritance > saved cwd > tab.startupCwd > workspace root. The last two are the
// caller's fallback (ptyDeps.cwd) whenever this returns undefined.
describe('resolvePaneSpawnCwd', () => {
  it('lets a split source cwd outrank the saved cwd', () => {
    expect(resolve({ spawnHints: { cwd: '/repo/app/src' } })).toBe('/repo/app/src')
  })

  it('lets a pending split lookup outrank the saved cwd', () => {
    expect(resolve({ spawnHints: { cwdPromise: Promise.resolve('/repo/app/src') } })).toBe(
      undefined
    )
  })

  it('respawns a cold-restored pane in its saved cwd', () => {
    expect(resolve({})).toBe('/repo/app/packages/web')
  })

  it('falls back to the tab startup cwd when the leaf has no saved cwd', () => {
    expect(resolve({ layout: { ...SAVED, cwdsByLeafId: {} } })).toBe(undefined)
  })

  it('ignores saved cwds in SSH and runtime worktrees', () => {
    setHost('ssh:target-1', 'target-1')
    expect(resolve({})).toBe(undefined)
    setHost('runtime:env-1', null)
    expect(resolve({})).toBe(undefined)
  })
})
