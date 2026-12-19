import type { CanUseTool, Options, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'

/** The slice of an SDK message this worker reads; the real `SDKMessage` union satisfies it. */
export type CompletionStreamMessage = {
  type: string
  subtype?: string
  message?: unknown
}

export type CompletionQueryFactory = (params: {
  prompt: AsyncIterable<SDKUserMessage>
  options: Options
}) => AsyncIterable<CompletionStreamMessage> & {
  close: () => void
  /** The SDK's initialize handshake; resolves once the CLI is up, before any prompt. */
  initializationResult?: () => Promise<unknown>
}

/**
 * One pre-warmed, single-use `claude` process.
 *
 * The CLI costs about two seconds to start and one to answer, so the process is
 * spawned before anyone types and sits on an open stdin until `run()` hands it
 * the prompt. Streaming-input mode is what makes that possible: the SDK writes
 * its initialize handshake and waits for the first user message.
 */
export type CompletionWorker = {
  /** Settles on the SDK handshake; rejects if the process dies first. */
  readonly ready: Promise<void>
  readonly used: boolean
  readonly exited: boolean
  run(userPrompt: string, signal?: AbortSignal): Promise<string>
  dispose(): void
}

export type CompletionWorkerOptions = {
  systemPrompt: string
  cwd: string
  model?: string
  env?: Record<string, string>
  /** The resolved CLI and the spawner that owns its process. */
  queryOverrides: Pick<Options, 'pathToClaudeCodeExecutable' | 'spawnClaudeCodeProcess'>
  queryImpl: CompletionQueryFactory
  /** Runs once when the worker closes: reaps what the SDK's own close leaves behind. */
  onDispose?: () => void
  /** Upper bound on a single answer; a stuck model must not pin the editor's request. */
  runTimeoutMs?: number
}

const DEFAULT_RUN_TIMEOUT_MS = 20_000

const denyAllTools: CanUseTool = () =>
  Promise.resolve({ behavior: 'deny', message: 'Completion uses no tools' })

export function createClaudeCompletionWorker(options: CompletionWorkerOptions): CompletionWorker {
  const promptGate = Promise.withResolvers<string | null>()
  const readiness = Promise.withResolvers<void>()
  // Unobserved rejections (a worker nobody awaited) must not crash main.
  readiness.promise.catch(() => {})
  const answerSettled = Promise.withResolvers<string>()
  answerSettled.promise.catch(() => {})
  const runTimeoutMs = options.runTimeoutMs ?? DEFAULT_RUN_TIMEOUT_MS

  let used = false
  let exited = false
  let disposed = false
  let answer = ''

  async function* prompts(): AsyncGenerator<SDKUserMessage> {
    const text = await promptGate.promise
    if (text === null) {
      return
    }
    yield {
      type: 'user',
      message: { role: 'user', content: text },
      parent_tool_use_id: null
    }
  }

  const stream = options.queryImpl({
    prompt: prompts(),
    options: {
      ...options.queryOverrides,
      ...(options.env ? { env: options.env } : {}),
      ...(options.model ? { model: options.model } : {}),
      cwd: options.cwd,
      systemPrompt: options.systemPrompt,
      // No tools, no settings, no transcript: the process is a completion function, not a session.
      tools: [],
      settingSources: [],
      persistSession: false,
      // Two, not one: a stray tool_use against the empty tool set would otherwise end the
      // query as `error_max_turns` with the text the model wrote afterwards never arriving.
      maxTurns: 2,
      thinking: { type: 'disabled' },
      canUseTool: denyAllTools
    }
  })

  // `system/init` is only emitted once the first turn starts, so a parked process
  // signals readiness through the handshake the SDK completes at spawn time.
  stream.initializationResult?.().then(
    () => readiness.resolve(),
    () => {}
  )

  const finish = (error: Error | null): void => {
    exited = true
    if (error) {
      readiness.reject(error)
      answerSettled.reject(error)
      return
    }
    readiness.reject(new Error('claude exited before it was ready'))
    answerSettled.resolve(answer)
  }

  void (async () => {
    try {
      for await (const message of stream) {
        if (message.type === 'system' && message.subtype === 'init') {
          readiness.resolve()
        } else if (message.type === 'assistant') {
          answer = assistantText(message.message) ?? answer
        } else if (message.type === 'result') {
          answerSettled.resolve(answer)
        }
      }
      finish(null)
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)))
    }
  })()

  const close = (): void => {
    if (disposed) {
      return
    }
    disposed = true
    promptGate.resolve(null)
    try {
      stream.close()
    } catch {
      // Already closed; the consumer loop reports the exit.
    }
    options.onDispose?.()
  }

  return {
    ready: readiness.promise,
    get used() {
      return used
    },
    get exited() {
      return exited
    },
    run(userPrompt, signal) {
      if (used) {
        return Promise.reject(new Error('completion worker already used'))
      }
      used = true
      if (signal?.aborted) {
        close()
        return Promise.reject(abortError())
      }
      promptGate.resolve(userPrompt)
      return new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => {
          close()
          reject(new Error(`claude completion timed out after ${runTimeoutMs}ms`))
        }, runTimeoutMs)
        const onAbort = (): void => {
          close()
          reject(abortError())
        }
        signal?.addEventListener('abort', onAbort, { once: true })
        answerSettled.promise.then(resolve, reject).finally(() => {
          clearTimeout(timeout)
          signal?.removeEventListener('abort', onAbort)
          close()
        })
      })
    },
    dispose: close
  }
}

function assistantText(message: unknown): string | null {
  const content = isRecord(message) ? message.content : null
  if (typeof content === 'string') {
    return content
  }
  if (!Array.isArray(content)) {
    return null
  }
  const text = content
    .map((block: unknown) =>
      isRecord(block) && block.type === 'text' && typeof block.text === 'string' ? block.text : ''
    )
    .join('')
  return text.length > 0 ? text : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function abortError(): Error {
  const error = new Error('completion cancelled')
  error.name = 'AbortError'
  return error
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}
