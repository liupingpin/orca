// Who may read a chat app's people: the owner's phone, never a teammate.
import { beforeEach, expect, it } from 'vitest'
import { BOTS_SHARE_WORKSPACES_CAPABILITY } from '../../../../shared/bot-runtime-capabilities'
import { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcCallerScope } from '../callers/rpc-caller-scope'
import { RpcDispatcher } from '../dispatcher'
import { botShareCallerScopeOf } from '../server/pairing/device-principal'
import { ALL_RPC_METHODS } from './rpc-method-registry'

const PEOPLE_CALLS: [method: string, params: unknown][] = [
  ['bots.discord.people', { guildId: '100000000000000001', query: '' }],
  ['bots.telegram.people', { telegramBotId: '7000000001', query: '' }],
  ['bots.lark.people', { appId: 'cli_00000000000000aa', query: '' }],
  ['bots.imessage.setup', { action: 'state' }]
]

let dispatcher: RpcDispatcher

beforeEach(() => {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: admission and these handlers read no more of the store.
  const store = { getBots: () => [], getSettings: () => ({}) } as unknown as ConstructorParameters<
    typeof OrcaRuntimeService
  >[0]
  const runtime = new OrcaRuntimeService(store)
  dispatcher = new RpcDispatcher({ runtime, methods: ALL_RPC_METHODS })
})

const callFrom = (callerScope: RpcCallerScope, method: string, params: unknown) =>
  dispatcher.dispatch(
    { id: 'r', authToken: '', method, params },
    {
      callerScope,
      pairedDeviceId: 'device',
      clientKind: callerScope.kind === 'mobile' ? 'mobile' : 'runtime',
      caller: { kind: 'paired-device', deviceId: 'device' }
    }
  )

// Fork: Feishu is the only chat app this build runs, so only its people can be read.
it('lets the owner’s phone read Feishu people, and no other chat app’s', async () => {
  for (const [method, params] of PEOPLE_CALLS) {
    expect(await callFrom({ kind: 'mobile' }, method, params), method).toMatchObject(
      method === 'bots.lark.people'
        ? { ok: true }
        : { ok: false, error: { code: 'method_not_found' } }
    )
  }
})

it('still refuses a teammate the people of the owner’s chat apps', async () => {
  const device = {
    deviceId: 'device',
    scope: 'runtime' as const,
    devicePublicKeyB64: '',
    pairedAt: 1,
    botId: 'bot-1',
    accountId: 'acct-mate'
  }
  for (const capabilities of [[], [BOTS_SHARE_WORKSPACES_CAPABILITY]]) {
    const teammate = botShareCallerScopeOf(device, capabilities)
    for (const [method, params] of PEOPLE_CALLS) {
      expect(await callFrom(teammate, method, params), method).toMatchObject({
        ok: false,
        error: { message: `Method '${method}' is not available to a shared agent's teammates` }
      })
    }
  }
})
