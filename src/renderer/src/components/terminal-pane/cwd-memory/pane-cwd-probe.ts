// OSC 7 is opt-in shell integration; without it the tracked cwd stays at the spawn folder and a
// restored pane reopens in the wrong place. After each command, ask the provider (/proc, libproc
// or lsof) instead. On Windows the local provider has no such source and answers '' (a no-op).
import type { PaneCwdMap } from '../layout/split/resolve-split-cwd'
import { isLocalCwdPaneTransport, type PaneCwdLocalityTransport } from './pane-cwd-locality'

// Matches resolve-split-cwd: sized for a cold `lsof -d cwd` on macOS.
export const PANE_CWD_PROBE_TIMEOUT_MS = 1000

/** Refreshes an unconfirmed pane cwd from the provider; true when the tracked cwd changed. */
export async function probePaneCwd(args: {
  paneCwdMap: PaneCwdMap
  paneId: number
  transport: PaneCwdLocalityTransport | undefined
  getCwd?: (ptyId: string) => Promise<string>
}): Promise<boolean> {
  const { paneCwdMap, paneId, transport } = args
  const ptyId = transport?.getPtyId() ?? null
  if (!ptyId || !isLocalCwdPaneTransport(transport)) {
    return false
  }
  const before = paneCwdMap.get(paneId)
  // A live OSC 7 pane already tracks every `cd`; a slower provider read must not overwrite it.
  if (!before || before.confirmed) {
    return false
  }
  const getCwd = args.getCwd ?? ((id: string) => window.api.pty.getCwd(id))
  let timer: ReturnType<typeof setTimeout> | undefined
  const cwd = await Promise.race<string | null>([
    getCwd(ptyId).catch(() => null),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), PANE_CWD_PROBE_TIMEOUT_MS)
    })
  ])
  clearTimeout(timer)
  const trimmed = cwd?.trim()
  if (!trimmed) {
    return false
  }
  // Why: the pane may have closed, or OSC 7 may have written its entry, while the probe was in
  // flight; any newer write wins over this read.
  const current = paneCwdMap.get(paneId)
  if (current !== before || current.cwd === trimmed) {
    return false
  }
  paneCwdMap.set(paneId, { ...current, cwd: trimmed, confirmed: false })
  return true
}
