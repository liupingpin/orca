// `orca bot reply` posts only from the live turn's own message, in a group thread or a direct message.
import { afterEach, expect, it } from 'vitest'
import { FakeLarkServer } from './__tests__/fake-lark-server'
import type { ActiveLarkTurnUi } from './lark-bridge-delivery'
import { larkEmojiType, liveLarkTurn, postLarkUpdate } from './lark-bridge-reply'
import { LarkRestClient } from './lark-rest-client'

const APP = 'cli_reply_test_0001'
const servers: FakeLarkServer[] = []

afterEach(async () => {
  for (const server of servers.splice(0)) {
    await server.close()
  }
})

async function harness() {
  const server = new FakeLarkServer()
  server.registerApp({ appId: APP, appSecret: 'sec', botOpenId: 'ou_bot', botName: 'Scout' })
  await server.start()
  servers.push(server)
  const client = new LarkRestClient({
    appId: APP,
    appSecret: 'sec',
    region: 'feishu',
    baseUrl: server.baseUrl
  })
  const turn = (isGroup: boolean, ask: string): ActiveLarkTurnUi => ({
    appId: APP,
    botName: 'Scout',
    chatId: isGroup ? 'oc_group' : 'oc_dm',
    // As a real turn: a direct message is answered with a new message, a group in its thread.
    ...(isGroup ? { replyToMessageId: ask } : {}),
    isGroup,
    deliveryIds: [ask],
    lastPatchedAt: 0,
    startedAt: 0
  })
  return { server, client, turn }
}

it('lets only the live turn post, for the message it answers', async () => {
  const { client, turn } = await harness()
  const turns = new Map([['conv', [turn(false, 'om_live'), turn(false, 'om_queued')]]])
  const getClient = () => client
  expect(liveLarkTurn(turns, getClient, 'conv', 'om_live').turn.deliveryIds).toEqual(['om_live'])
  // A queued ask, another turn's message or an unknown conversation cannot redirect it.
  for (const [conv, delivery] of [
    ['conv', 'om_queued'],
    ['conv', 'om_other'],
    ['gone', 'om_live']
  ]) {
    expect(() => liveLarkTurn(turns, getClient, conv!, delivery!)).toThrow('no_current_turn')
  }
})

it('posts words then each file, into a group thread or a direct message', async () => {
  const { server, client, turn } = await harness()
  const options = { replyInThreadDisabled: new Set<string>(), uuid: 'r1' }
  await postLarkUpdate(client, turn(false, 'om_dm'), { text: 'Halfway there' }, options)
  const files = [
    { name: 'shot.png', bytes: Buffer.from('png') },
    { name: 'run.log', bytes: Buffer.from('log') }
  ]
  await postLarkUpdate(client, turn(true, 'om_grp'), { text: 'Done', files }, options)
  expect(
    server.ops.map(({ kind, targetId, msgType, replyInThread }) => ({
      kind,
      targetId,
      msgType,
      replyInThread
    }))
  ).toEqual([
    { kind: 'send', targetId: 'oc_dm', msgType: 'interactive', replyInThread: undefined },
    { kind: 'reply', targetId: 'om_grp', msgType: 'interactive', replyInThread: true },
    { kind: 'reply', targetId: 'om_grp', msgType: 'image', replyInThread: true },
    { kind: 'reply', targetId: 'om_grp', msgType: 'file', replyInThread: true }
  ])
  // Images go through the image upload endpoint, other files through the file one.
  expect(server.imageUploads.map((upload) => upload.fileName)).toEqual(['shot.png'])
  expect(server.uploads.map((upload) => upload.fileName)).toEqual(['run.log'])
})

it('reacts with Feishu emoji types, from Slack-style names too', async () => {
  const { server, client } = await harness()
  for (const emoji of [':thumbsup:', 'white_check_mark', 'OnIt']) {
    await client.addReaction('om_ask', larkEmojiType(emoji))
  }
  expect(server.reactions.map((reaction) => reaction.emojiType)).toEqual([
    'THUMBSUP',
    'DONE',
    'OnIt'
  ])
})
