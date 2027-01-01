import { randomUUID } from 'node:crypto'
import { readCallerPaneKey } from '../../shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'
import { readInjectedAgentSessionId } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import {
  CONNECTOR_REPLY_MAX_FILES,
  type ConnectorActionArgs
} from '../../shared/connector-action-contract'
import {
  CONNECTOR_REPLY_CLOUD_FILES,
  CONNECTOR_REPLY_MAX_FILE_BYTES,
  CONNECTOR_REPLY_UNAVAILABLE
} from '../../shared/rpc-contract/connectors/connector-params'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { getOptionalStringFlag, getPresentNonBlankRepeatedStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import type { RuntimeRpcSuccess } from '../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import {
  localFile,
  newPostId,
  uploadArgs,
  uploadFile,
  type LocalFile
} from '../slack/slack-action-files'
import { readMessageText } from '../slack/slack-action-args'
import type { ActionResult } from '../slack/slack-action-format'
import {
  formatAttached,
  formatReply,
  REPLY_REFUSALS as SHARED_REPLY_REFUSALS,
  type BotReplyResult,
  type ConnectorReply
} from './bot-reply-format'
import { leaveThread } from './bot-reply-leave-thread'

// The host retries an unavailable cloud itself, waiting out Retry-After, so the call can take a while.
const REPLY_TIMEOUT_MS = 180_000
// File replies on local connectors (Feishu) upload bytes during the RPC call (up to 10 files).
const FILE_REPLY_TIMEOUT_MS = 600_000

// A host that can't post for anyone: connectors off or Feishu not connected.
const REPLY_UNAVAILABLE_CODES = new Set(['connector_not_connected', 'connectors_disabled'])

// Each says what was true and what to do instead. Feishu is the only built-in connector, so these
// speak of it; a Home chat or automation run is the common case.
const REPLY_REFUSALS: Readonly<Record<string, string>> = {
  ...SHARED_REPLY_REFUSALS,
  not_a_cloud_conversation:
    "Nothing was posted: this chat isn't answering a Feishu message right now. Put it in your final message, which goes wherever this chat's results go.",
  no_current_turn:
    'Nothing was posted: the Feishu message this chat was answering is already answered. Put it in your final message.',
  invalid_reply_file:
    "Nothing was posted: Orca couldn't read one of the files, or it is over 30 MB."
}

type ReplyCaller = { paneKey: string } | { sessionId: string }

function replyCaller(): ReplyCaller {
  // A chat can inherit its launching terminal's pane, but only its session identifies the live turn.
  const sessionId = readInjectedAgentSessionId()
  if (sessionId) {
    return { sessionId }
  }
  const paneKey = readCallerPaneKey(process.env)
  if (paneKey) {
    return { paneKey }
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

type ActResponse =
  | { ok: true; result: ActionResult & { place?: string } }
  | { ok: false; refusal: string; message: string }

/** One `reply` act: a file's upload slot, or the files staged for it with its words. */
async function replyAct(
  client: HandlerContext['client'],
  sessionId: string,
  args: ConnectorActionArgs
): Promise<RuntimeRpcSuccess<ActionResult & { place?: string }>> {
  const answer = await client
    .call<ActResponse>(
      'connector.act',
      { sessionId, verb: 'reply', args },
      { timeoutMs: REPLY_TIMEOUT_MS }
    )
    .catch(refusalOf)
  if (!answer.result.ok) {
    throw new RuntimeClientError(answer.result.refusal, answer.result.message)
  }
  return { ...answer, result: answer.result.result }
}

const withText = (text: string | undefined) => (text ? { text } : {})

/** Sends --file via connector.reply: the host reads each file from its path and posts it. A cloud
 *  conversation's host redirects to staging each file in the thread instead. */
async function replyWithFiles(
  client: HandlerContext['client'],
  caller: ReplyCaller,
  sessionId: string,
  files: readonly LocalFile[],
  text: string | undefined
): Promise<
  RuntimeRpcSuccess<ActionResult & { place?: string; posts: number; unconfirmed?: true }>
> {
  try {
    const localFiles = files.map(({ path, name }) => ({ path, name }))
    const posted = await client.call<ConnectorReply & { posts?: number }>(
      'connector.reply',
      // Minted once here, so the host's retries post it once.
      { ...caller, replyId: randomUUID(), ...withText(text), files: localFiles },
      { timeoutMs: FILE_REPLY_TIMEOUT_MS }
    )
    return { ...posted, result: { ...posted.result, posts: posted.result.posts ?? files.length } }
  } catch (error: unknown) {
    if (error instanceof RuntimeClientError && error.code === CONNECTOR_REPLY_CLOUD_FILES) {
      const staged = await stageReplyFiles(client, sessionId, files)
      const args = { files: staged, ...withText(text), postId: newPostId() }
      const posted = await replyAct(client, sessionId, args)
      return { ...posted, result: { ...posted.result, posts: 1 } }
    }
    return refusalOf(error)
  }
}

/** Each file takes a slot in the thread and goes there from disk; nothing is posted yet. */
async function stageReplyFiles(
  client: HandlerContext['client'],
  sessionId: string,
  files: readonly LocalFile[]
): Promise<string[]> {
  const staged: string[] = []
  for (const file of files) {
    const postId = newPostId()
    const slot = await replyAct(client, sessionId, { ...uploadArgs(file), postId })
    if (!slot.result.upload) {
      throw new RuntimeClientError(
        'cloud_lacks_direct_files',
        "Orca Cloud didn't say where to send the file; nothing was posted. Update Orca and try again."
      )
    }
    await uploadFile(slot.result.upload.url, file)
    staged.push(postId)
  }
  return staged
}

export const BOT_REPLY_HANDLERS: Record<string, CommandHandler> = {
  'bot reply': async ({ flags, client, json, cwd }) => {
    if (flags.has('leave-thread')) {
      return leaveThread({ client, flags, json })
    }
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
    const sessionId = 'sessionId' in caller ? caller.sessionId : undefined
    if ((emoji || paths.length > 0) && !sessionId) {
      throw new RuntimeClientError(
        'invalid_argument',
        "--react and --file work only in a bot's chat."
      )
    }
    // Check every local path before sending a reaction or requesting a reply.
    const files = await Promise.all(
      paths.map(async (path) => {
        const file = await localFile(cwd, path)
        if (file.size > CONNECTOR_REPLY_MAX_FILE_BYTES) {
          throw new RuntimeClientError(
            'invalid_argument',
            `${file.name} is too large; Feishu takes files up to 30 MB.`
          )
        }
        return file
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
    // With files, --text goes with them; the host this chat runs on reads each from its path.
    const attached =
      files.length > 0 && sessionId
        ? await replyWithFiles(client, caller, sessionId, files, text)
        : undefined
    const replied =
      text && files.length === 0
        ? await client
            .call<ConnectorReply>(
              'connector.reply',
              // Minted once here, so the host's retries post it once.
              { ...caller, replyId: randomUUID(), text },
              { timeoutMs: REPLY_TIMEOUT_MS }
            )
            .catch(refusalOf)
        : undefined
    const envelope = replied ?? attached ?? reacted
    if (!envelope) {
      return
    }
    const result: BotReplyResult = {
      ...(reacted && emoji ? { reacted: emoji } : {}),
      ...(replied ? { reply: replied.result } : {}),
      ...(attached ? { attached: { ...attached.result, files: files.length } } : {})
    }
    printResult({ ...envelope, result }, json, (value) =>
      [
        ...(value.reacted ? [`Reacted ${value.reacted}.`] : []),
        ...(value.reply ? [formatReply(value.reply)] : []),
        ...(value.attached ? [formatAttached(value.attached)] : [])
      ].join('\n')
    )
  }
}
