import { describe, expect, it, vi } from 'vitest'
import type { Options, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import {
  createClaudeCompletionWorker,
  isAbortError,
  type CompletionQueryFactory,
  type CompletionStreamMessage
} from './claude-completion-worker'

const INIT: CompletionStreamMessage = { type: 'system', subtype: 'init' }

function assistant(text: string): CompletionStreamMessage {
  return { type: 'assistant', message: { content: [{ type: 'text', text }] } }
}

function result(subtype = 'success'): CompletionStreamMessage {
  return { type: 'result', subtype }
}

function promptText(message: SDKUserMessage): string {
  return typeof message.message.content === 'string' ? message.message.content : '<blocks>'
}

/** A stand-in CLI: emits init at once, then answers each prompt it is handed. */
function fakeQuery(
  answer: (prompt: string) => CompletionStreamMessage[] = (prompt) => [
    assistant(`echo:${prompt}`),
    result()
  ],
  beforeEachPrompt: () => Promise<void> = () => Promise.resolve()
) {
  const received: string[] = []
  const closed = vi.fn()
  let capturedOptions: Options | null = null
  const impl: CompletionQueryFactory = ({ prompt, options }) => {
    capturedOptions = options
    const iterator = (async function* (): AsyncGenerator<CompletionStreamMessage> {
      yield INIT
      for await (const message of prompt) {
        await beforeEachPrompt()
        const text = promptText(message)
        received.push(text)
        yield* answer(text)
      }
    })()
    return Object.assign(iterator, { close: closed })
  }
  return { impl, received, closed, options: () => capturedOptions }
}

const baseOptions = {
  systemPrompt: 'sys',
  cwd: '/tmp',
  queryOverrides: { pathToClaudeCodeExecutable: '/bin/claude' }
}

describe('createClaudeCompletionWorker', () => {
  it('is ready before any prompt is sent and answers the prompt it is given', async () => {
    const fake = fakeQuery()
    const worker = createClaudeCompletionWorker({ ...baseOptions, queryImpl: fake.impl })
    await worker.ready
    expect(fake.received).toEqual([])
    expect(worker.used).toBe(false)
    await expect(worker.run('hello')).resolves.toBe('echo:hello')
    expect(fake.received).toEqual(['hello'])
    expect(worker.used).toBe(true)
    expect(fake.closed).toHaveBeenCalled()
  })

  it('spawns a toolless, settings-free, non-persisted query with the fixed system prompt', async () => {
    const fake = fakeQuery()
    createClaudeCompletionWorker({
      ...baseOptions,
      model: 'haiku',
      env: { A: '1' },
      queryImpl: fake.impl
    })
    expect(fake.options()).toMatchObject({
      pathToClaudeCodeExecutable: '/bin/claude',
      model: 'haiku',
      env: { A: '1' },
      cwd: '/tmp',
      systemPrompt: 'sys',
      tools: [],
      settingSources: [],
      persistSession: false,
      thinking: { type: 'disabled' }
    })
  })

  it('returns the assistant text even when the result subtype is not success', async () => {
    const fake = fakeQuery(() => [assistant('return a + b'), result('error_max_turns')])
    const worker = createClaudeCompletionWorker({ ...baseOptions, queryImpl: fake.impl })
    await expect(worker.run('p')).resolves.toBe('return a + b')
  })

  it('refuses a second run', async () => {
    const fake = fakeQuery()
    const worker = createClaudeCompletionWorker({ ...baseOptions, queryImpl: fake.impl })
    await worker.run('one')
    await expect(worker.run('two')).rejects.toThrow('already used')
  })

  it('closes the process and reports cancellation when aborted mid-answer', async () => {
    let releaseAnswer!: () => void
    const gate = new Promise<void>((resolve) => {
      releaseAnswer = resolve
    })
    const fake = fakeQuery(undefined, () => gate)
    const worker = createClaudeCompletionWorker({ ...baseOptions, queryImpl: fake.impl })
    await worker.ready
    const controller = new AbortController()
    const pending = worker.run('slow', controller.signal)
    controller.abort()
    await expect(pending).rejects.toSatisfy(isAbortError)
    expect(fake.closed).toHaveBeenCalled()
    releaseAnswer()
  })

  it('dispose ends an unused worker without ever sending a prompt, reaping it once', async () => {
    const fake = fakeQuery()
    const onDispose = vi.fn()
    const worker = createClaudeCompletionWorker({
      ...baseOptions,
      queryImpl: fake.impl,
      onDispose
    })
    await worker.ready
    worker.dispose()
    worker.dispose()
    await vi.waitFor(() => expect(worker.exited).toBe(true))
    expect(fake.received).toEqual([])
    expect(onDispose).toHaveBeenCalledTimes(1)
  })

  it('rejects ready when the process dies before init', async () => {
    const impl: CompletionQueryFactory = () => ({
      [Symbol.asyncIterator]: () => ({
        next: () => Promise.reject(new Error('spawn failed'))
      }),
      close: vi.fn()
    })
    const worker = createClaudeCompletionWorker({ ...baseOptions, queryImpl: impl })
    await expect(worker.ready).rejects.toThrow('spawn failed')
    await expect(worker.run('x')).rejects.toThrow('spawn failed')
  })
})
