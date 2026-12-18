// Cwd memory only covers shells on this machine: an SSH or runtime host owns its own paths.
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { isRemoteRuntimePtyId } from '../../../../../shared/remote-runtime/remote-runtime-pty-id'
import type { PtyTransport } from '../pty-transport/pty-transport-types'

export type PaneCwdLocalityTransport = Pick<PtyTransport, 'getPtyId'> &
  Partial<Pick<PtyTransport, 'getConnectionId' | 'getExecutionHostId'>>

/** Whether this pane's shell runs locally, so its cwd may be probed and persisted. */
export function isLocalCwdPaneTransport(transport: PaneCwdLocalityTransport | undefined): boolean {
  if (!transport) {
    return false
  }
  const ptyId = transport.getPtyId()
  if (ptyId && isRemoteRuntimePtyId(ptyId)) {
    return false
  }
  if (transport.getConnectionId?.()) {
    return false
  }
  const executionHostId = transport.getExecutionHostId?.()
  return !executionHostId || executionHostId === LOCAL_EXECUTION_HOST_ID
}

/** Whether a worktree's terminals spawn locally; restored cwds of SSH/runtime worktrees are ignored. */
export function isLocalCwdWorktree(args: {
  executionHostId: string
  connectionId: string | null | undefined
}): boolean {
  return args.executionHostId === LOCAL_EXECUTION_HOST_ID && !args.connectionId
}
