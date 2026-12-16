import { randomUUID } from 'node:crypto'
import { ORCA_SCRUB_SAFE_PANE_ENV } from '../../shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'
import { readInjectedAgentSessionId } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { CONNECTOR_REPLY_MAX_FILES } from '../../shared/connector-action-contract'
import {
  CONNECTOR_REPLY_MAX_FILE_BYTES,
  CONNECTOR_REPLY_UNAVAILABLE
} from '../../shared/rpc-contract/connectors/connector-params'
import type { CommandHandler } from '../dispatch/dispatch'
import { getOptionalStringFlag, getPresentNonBlankRepeatedStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { localFile } from '../slack/slack-action-files'
import { readMessageText } from '../slack/slack-action-args'
import { formatReply, type ConnectorReply } from './bot-reply-format'

// Files ride in the request, so a large one takes a while to reach Feishu.
const REPLY_TIMEOUT_MS = 180_000

// A host that can't post for anyone: connectors off or Feishu not connected.
const REPLY_UNAVAILABLE_CODES = new Set(['connector_not_connected', 'connectors_disabled'])

// Each says what was true and what to do instead; a Home chat or automation run is the common case.
const REPLY_REFUSALS: Readonly<Record<string, string>> = {
  not_a_cloud_conversation:
    "Nothing was posted: this chat isn't answering a Feishu message right now. Put it in your final message, which goes wherever this chat's results go.",
  no_current_turn:
    'Nothing was posted: the Feishu message this chat was answering is already answered. Put it in your final message.',
  bot_chat_reply:
    'Nothing was posted: this is your Chat, which has no one conversation to post into. Your final message is posted when you finish.',
  not_this_bots_conversation:
    "Nothing was posted: this chat's conversation doesn't belong to this bot.",
  invalid_reply_file:
    "Nothing was posted: Orca couldn't read one of the files, or it is over 30 MB."
}

type ReplyCaller = { paneKey: string } | { sessionId: string }

function replyCaller(): ReplyCaller {
  // Claude can scrub names containing KEY from its tools' environment; the alias survives.
  const paneKey = process.env.ORCA_PANE_KEY || process.env[ORCA_SCRUB_SAFE_PANE_ENV]
  // A native chat's agent has no pane; its session id names the chat.
  const sessionId = readInjectedAgentSessionId()
  if (paneKey) {
    return { paneKey }
  }
  if (sessionId) {
    return { sessionId }
  }
  throw new RuntimeClientError(
    'invalid_argument',
    "Run this from a bot's chat while it answers a Feishu message."
  )
}

function refusalOf(error: unknown): never {
  if (error instanceof RuntimeClientError && REPLY_UNAVAILABLE_CODES.has(error.code)) {
    throw new RuntimeClientError('not_a_cloud_conversation', CONNECTOR_REPLY_UNAVAILABLE)
  }
  const refusal = error instanceof RuntimeClientError && REPLY_REFUSALS[error.code]
  if (refusal) {
    throw new RuntimeClientError(error.code, refusal)
  }
  throw error
}

type BotReplyResult = { reacted?: string; reply?: ConnectorReply & { files?: number } }

export const BOT_REPLY_HANDLERS: Record<string, CommandHandler> = {
  'bot reply': async ({ flags, client, json, cwd }) => {
    const text = await readMessageText(flags, cwd, false)
    const emoji = getOptionalStringFlag(flags, 'react')
    const paths = getPresentNonBlankRepeatedStringFlag(flags, 'file')
    if (!text && !emoji && paths.length === 0) {
      throw new RuntimeClientError(
        'invalid_argument',
        'Give --text, --text-file, --file or --react.'
      )
    }
    if (paths.length > CONNECTOR_REPLY_MAX_FILES) {
      throw new RuntimeClientError(
        'invalid_argument',
        `A reply takes up to ${CONNECTOR_REPLY_MAX_FILES} files; send the rest in another reply.`
      )
    }
    const caller = replyCaller()
    const sessionId = readInjectedAgentSessionId()
    if ((emoji || paths.length > 0) && !sessionId) {
      throw new RuntimeClientError(
        'invalid_argument',
        "--react and --file work only in a bot's chat."
      )
    }
    // All read before anything posts, so a missing or oversized file posts nothing.
    const files = await Promise.all(
      paths.map(async (path) => {
        const file = await localFile(cwd, path)
        if (file.size > CONNECTOR_REPLY_MAX_FILE_BYTES) {
          throw new RuntimeClientError(
            'invalid_argument',
            `${file.name} is too large; Feishu takes files up to 30 MB.`
          )
        }
        // The host this chat runs on reads it from there.
        return { name: file.name, path: file.path }
      })
    )
    const reacted =
      emoji && sessionId
        ? await client
            .call<{ ok: true }>(
              'connector.react',
              { sessionId, emoji },
              { timeoutMs: REPLY_TIMEOUT_MS }
            )
            .catch(refusalOf)
        : undefined
    const replied =
      text || files.length > 0
        ? await client
            .call<ConnectorReply>(
              'connector.reply',
              // Minted once here, so the host's retries post it once.
              {
                ...caller,
                replyId: randomUUID(),
                ...(text ? { text } : {}),
                ...(files.length > 0 ? { files } : {})
              },
              { timeoutMs: REPLY_TIMEOUT_MS }
            )
            .catch(refusalOf)
        : undefined
    const envelope = replied ?? reacted
    if (!envelope) {
      return
    }
    const result: BotReplyResult = {
      ...(reacted && emoji ? { reacted: emoji } : {}),
      ...(replied
        ? { reply: { ...replied.result, ...(files.length > 0 ? { files: files.length } : {}) } }
        : {})
    }
    printResult({ ...envelope, result }, json, (value) =>
      [
        ...(value.reacted ? [`Reacted ${value.reacted}.`] : []),
        ...(value.reply ? [formatReply(value.reply)] : []),
        ...(value.reply?.files
          ? [`With ${value.reply.files} file${value.reply.files === 1 ? '' : 's'}.`]
          : [])
      ].join('\n')
    )
  }
}
