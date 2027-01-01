import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { dispatch, type HandlerContext } from '../../../src/cli/dispatch/dispatch'
import { OrchestrationRequestEvidence } from '../../../src/cli/orchestration/identity/orchestration-compatibility-envelope'
import { RuntimeClientError } from '../../../src/cli/runtime/connection/types'
import type { LarkUpdate } from '../../../src/main/lark/lark-bridge-reply'
import { setStructuredAgentSessionHost } from '../../../src/main/native-chat/agent-session-wire/host/structured-agent-session-registry'
import { createQueuedMessageTestRig } from '../../../src/main/native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig.test-fixture'
import type { OrcaRuntimeService } from '../../../src/main/runtime/orca-runtime'
import { RpcDispatcher } from '../../../src/main/runtime/rpc/dispatcher'
import { CONNECTOR_METHODS } from '../../../src/main/runtime/rpc/methods/connectors/connector'
import { chatPaneKey } from '../../../src/shared/agent-session/view/structured-agent-session-projection'

const SESSION = '55555555-5555-4555-8555-555555555555'

afterEach(() => {
  setStructuredAgentSessionHost(null)
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

async function conversation(source: 'lark' | 'slack') {
  const dir = await mkdtemp(join(tmpdir(), 'reply-file-test-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const rig = await createQueuedMessageTestRig({ sessionId: SESSION })
  onTestFinished(() => rig.dispose())
  setStructuredAgentSessionHost(rig.host)
  vi.stubEnv('ORCA_AGENT_SESSION_ID', SESSION)
  vi.stubEnv('ORCA_PANE_KEY', 'inherited-terminal')
  vi.stubEnv('ORCA_CLI_CWD', undefined)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const updates: LarkUpdate[] = []
  const runtime = {
    getRuntimeId: () => 'test-runtime',
    getOrchestrationDb: () => null,
    ensureStructuredAgentSessionHost: async () => {},
    getExternalConversationSeam: () => ({
      replyTarget: (pane: string) =>
        pane === chatPaneKey(SESSION)
          ? {
              key: { source, externalId: 'thread' },
              bot: { kind: 'bot-chat', botId: 'report-bot' },
              turnId: 2,
              answerDeliveryId: 'om_ask'
            }
          : null
    }),
    larkHost: {
      bridge: {
        postUpdate: async (_thread: string, _delivery: string, update: LarkUpdate) => {
          updates.push(update)
        }
      }
    }
  }
  const rpc = new RpcDispatcher({
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the session is real, only the conversation and Feishu transport are local doubles.
    runtime: runtime as unknown as OrcaRuntimeService,
    methods: CONNECTOR_METHODS
  })
  const call = async (method: string, params: unknown) => {
    const evidence = new OrchestrationRequestEvidence(process.env)
    const response = await rpc.dispatch({
      id: 'req',
      authToken: 'test-token',
      method,
      params,
      ...evidence.envelopeFor(method, { remote: false, mutation: true, requestId: undefined })
    })
    if (!response.ok) {
      throw new RuntimeClientError(response.error.code, response.error.message)
    }
    return response
  }
  const send = () =>
    dispatch(['bot', 'reply'], {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the CLI only uses call.
      client: { call } as unknown as HandlerContext['client'],
      cwd: dir,
      json: false,
      flags: new Map([
        ['text', 'Attached report.'],
        ['file', 'report.html']
      ])
    })
  return { dir, send, updates, call }
}

it('preserves the bytes of an explicitly selected file for the verified chat even with an inherited pane', async () => {
  const { dir, send, updates } = await conversation('lark')
  const bytes = Buffer.from('<script>show("/Users/example/project/file.ts")</script>\r\n')
  await writeFile(join(dir, 'report.html'), bytes)
  await send()
  expect(updates).toEqual([{ text: 'Attached report.', files: [{ name: 'report.html', bytes }] }])
})

it('never redirects a Slack attachment into Feishu', async () => {
  const { dir, call, updates } = await conversation('slack')
  const path = join(dir, 'report.html')
  await writeFile(path, 'private')
  await expect(
    call('connector.reply', {
      sessionId: SESSION,
      replyId: 'reply',
      text: 'Attached report.',
      files: [{ name: 'report.html', path }]
    })
  ).rejects.toMatchObject({ code: 'cloud_files_redirect' })
  expect(updates).toEqual([])
})

it.each(['missing', 'oversized'])(
  'rejects a %s attachment without posting a partial batch',
  async (kind) => {
    const { dir, call, updates } = await conversation('lark')
    if (kind === 'oversized') {
      const file = join(dir, 'second.txt')
      await writeFile(file, '')
      await truncate(file, 30 * 1024 * 1024 + 1)
    }
    await writeFile(join(dir, 'first.txt'), 'first')
    await expect(
      call('connector.reply', {
        sessionId: SESSION,
        replyId: 'reply',
        text: 'Both files',
        files: ['first.txt', 'second.txt'].map((name) => ({ name, path: join(dir, name) }))
      })
    ).rejects.toMatchObject({ code: 'invalid_reply_file' })
    expect(updates).toEqual([])
  }
)
