// A bot's GitHub connector watches repos with gh on the bot's own computer, which may be a paired one.
import { useEffect, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { ExecutionHostId } from '../../../shared/execution-host/execution-host'
import type { LocalSignIns } from '../../../shared/bots/bot-connectors-view'
import { botHostTarget } from './bot-hosts'

export type LocalGitHub = { gh: LocalSignIns['gh']; login: string | null }
export type LocalGitHubView =
  | { status: 'loading' }
  | { status: 'ready'; github: LocalGitHub }
  | { status: 'failed' }

export function readLocalGitHub(hostId: ExecutionHostId): Promise<LocalGitHub> {
  return callRuntimeRpc<LocalGitHub>(botHostTarget(hostId), 'bots.gh.status', undefined)
}

export function useLocalGitHub(hostId: ExecutionHostId, enabled: boolean) {
  const [view, setView] = useState<LocalGitHubView>({ status: 'loading' })
  const [round, setRound] = useState(0)
  useEffect(() => {
    if (!enabled) {
      return
    }
    let live = true
    setView({ status: 'loading' })
    readLocalGitHub(hostId).then(
      (github) => live && setView({ status: 'ready', github }),
      () => live && setView({ status: 'failed' })
    )
    return () => {
      live = false
    }
  }, [hostId, enabled, round])
  return { view, recheck: () => setRound((value) => value + 1) }
}
