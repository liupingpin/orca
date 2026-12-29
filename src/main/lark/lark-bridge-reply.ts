// `orca bot reply` for Feishu: words, files and an emoji from the live turn, before its answer.
import { extname } from 'node:path'
import { deliverLarkAnswer } from './lark-answer-delivery'
import {
  deliverLarkMessage,
  type ActiveLarkTurnUi,
  type LarkDeliveryTarget
} from './lark-bridge-delivery'
import { asLarkRecord, asLarkString } from './lark-http-transport'
import { larkMentionText } from './lark-mentions'
import type { LarkRestClient } from './lark-rest-client'

export type LarkReplyFile = { name: string; bytes: Buffer }
export type LarkUpdate = { text?: string; files?: readonly LarkReplyFile[] }

/** Only the live turn answering `deliveryId` can post, in a group thread or a direct message;
 *  a queued ask cannot redirect it. */
export function liveLarkTurn(
  turns: ReadonlyMap<string, readonly ActiveLarkTurnUi[]>,
  getClient: (appId: string) => LarkRestClient | null,
  externalId: string,
  deliveryId: string
): { turn: ActiveLarkTurnUi; client: LarkRestClient } {
  const turn = turns.get(externalId)?.[0]
  if (!turn?.deliveryIds.includes(deliveryId)) {
    throw new Error('no_current_turn')
  }
  const client = getClient(turn.appId)
  if (!client) {
    throw new Error('connector_not_connected')
  }
  return { turn, client }
}

async function uploadLarkImage(client: LarkRestClient, file: LarkReplyFile): Promise<string> {
  const form = new FormData()
  form.set('image_type', 'message')
  form.set('image', new Blob([new Uint8Array(file.bytes)]), file.name)
  const res = await client.authedMultipart('/open-apis/im/v1/images', form)
  const data = asLarkRecord(res.data)
  return asLarkString(data?.image_key) ?? ''
}

/** Words first, then each file as its own message. */
export async function postLarkUpdate(
  client: LarkRestClient,
  turn: ActiveLarkTurnUi,
  update: LarkUpdate,
  options: { replyInThreadDisabled: Set<string>; uuid: string }
): Promise<void> {
  if (update.text) {
    const words = await larkMentionText(client, turn, update.text)
    await deliverLarkAnswer(client, turn, { ...words, footerText: turn.botName }, options)
  }
  if (update.files?.length) {
    await deliverLarkReplyFiles(client, turn, update.files, options)
  }
}

const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.bmp',
  '.ico',
  '.tif',
  '.tiff',
  '.heic'
])
// Feishu takes images up to 10 MB as images; a larger one still goes as a file.
const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const FILE_TYPES: Readonly<Record<string, 'pdf' | 'doc' | 'xls' | 'ppt' | 'mp4' | 'opus'>> = {
  '.pdf': 'pdf',
  '.doc': 'doc',
  '.docx': 'doc',
  '.xls': 'xls',
  '.xlsx': 'xls',
  '.ppt': 'ppt',
  '.pptx': 'ppt',
  '.mp4': 'mp4',
  '.opus': 'opus'
}

/** Each file is its own Feishu message; `uuid` keeps a retried reply from posting it twice. */
export async function deliverLarkReplyFiles(
  client: LarkRestClient,
  target: LarkDeliveryTarget,
  files: readonly LarkReplyFile[],
  options: { replyInThreadDisabled: Set<string>; uuid: string }
): Promise<void> {
  for (const [index, file] of files.entries()) {
    const extension = extname(file.name).toLowerCase()
    const uuid = `${options.uuid}:f${index}`
    if (IMAGE_EXTENSIONS.has(extension) && file.bytes.length <= MAX_IMAGE_BYTES) {
      const imageKey = await uploadLarkImage(client, file)
      if (!imageKey) {
        throw new Error(`Feishu did not take ${file.name}`)
      }
      await deliverLarkMessage(
        client,
        target,
        'image',
        { image_key: imageKey },
        { ...options, uuid }
      )
      continue
    }
    const { fileKey } = await client.uploadFile({
      fileName: file.name,
      fileType: FILE_TYPES[extension] ?? 'stream',
      bytes: file.bytes
    })
    if (!fileKey) {
      throw new Error(`Feishu did not take ${file.name}`)
    }
    await deliverLarkMessage(client, target, 'file', { file_key: fileKey }, { ...options, uuid })
  }
}

// Slack-style names agents reach for, to Feishu's emoji_type; anything else goes as written.
const EMOJI_ALIASES: Readonly<Record<string, string>> = {
  thumbsup: 'THUMBSUP',
  '+1': 'THUMBSUP',
  ok_hand: 'OK',
  ok: 'OK',
  white_check_mark: 'DONE',
  done: 'DONE',
  heavy_check_mark: 'CheckMark',
  heart: 'HEART',
  smile: 'SMILE',
  thinking_face: 'THINKING',
  eyes: 'GLANCE'
}

export function larkEmojiType(emoji: string): string {
  const name = emoji.trim().replace(/^:|:$/g, '')
  return EMOJI_ALIASES[name.toLowerCase()] ?? name
}
