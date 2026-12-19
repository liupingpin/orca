import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EditorInlineCompletionSettings } from '../../shared/editor/inline-completion/editor-inline-completion-settings'
import type { CompletionWorker, CompletionWorkerOptions } from './claude-completion-worker'
import { InlineCompletionService, type CompletionLaunch } from './inline-completion-service'

type FakeWorker = CompletionWorker & {
  options: CompletionWorkerOptions
  disposeCalls: number
  resolveReady: () => void
  answer: (text: string) => void
}

function fakeWorker(options: CompletionWorkerOptions, failRun: boolean): FakeWorker {
  const ready = Promise.withResolvers<void>()
  const result = Promise.withResolvers<string>()
  let used = false
  let exited = false
  const worker: FakeWorker = {
    options,
    ready: ready.promise,
    disposeCalls: 0,
    resolveReady: () => ready.resolve(),
    answer: (text) => result.resolve(text),
    get used() {
      return used
    },
    get exited() {
      return exited
    },
    run: (_prompt, signal) => {
      used = true
      if (failRun) {
        return Promise.reject(new Error('boom'))
      }
      return new Promise<string>((resolve, reject) => {
        const abort = (): void => {
          const error = new Error('cancelled')
          error.name = 'AbortError'
          reject(error)
        }
        if (signal?.aborted) {
          abort()
          return
        }
        signal?.addEventListener('abort', abort)
        void result.promise.then(resolve)
      })
    },
    dispose: () => {
      worker.disposeCalls += 1
      exited = true
    }
  }
  return worker
}

const request = {
  requestId: 'r1',
  filePath: 'src/a.go',
  languageId: 'go',
  prefix: 'func Add(a, b int) int {\n\t',
  suffix: '\n}\n',
  trigger: 'auto' as const
}

/** Lets the awaited launch lookup settle so the service spawns. */
const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0)
}

describe('InlineCompletionService', () => {
  let settings: EditorInlineCompletionSettings
  let workers: FakeWorker[]
  let service: InlineCompletionService
  let failNextRun: boolean
  let fingerprint: string
  let resolveLaunch: ReturnType<typeof vi.fn<() => Promise<CompletionLaunch>>>

  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'info').mockImplementation(() => {})
    settings = { editorInlineCompletion: 'auto' }
    workers = []
    failNextRun = false
    fingerprint = 'account-a'
    resolveLaunch = vi.fn(() =>
      Promise.resolve({
        fingerprint,
        workerOptions: () => ({
          cwd: '/home',
          model: 'haiku',
          queryImpl: () => {
            throw new Error('fake workers never query')
          },
          queryOverrides: { pathToClaudeCodeExecutable: '/bin/claude' }
        })
      })
    )
    service = new InlineCompletionService({
      getSettings: () => settings,
      resolveLaunch,
      createWorker: (options) => {
        const worker = fakeWorker(options, failNextRun)
        failNextRun = false
        workers.push(worker)
        return worker
      },
      idleMs: 1_000,
      launchTtlMs: 5_000
    })
  })

  afterEach(() => {
    service.dispose()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('answers off without resolving claude or spawning anything', async () => {
    settings = {}
    await expect(service.complete(request)).resolves.toEqual({
      requestId: 'r1',
      text: null,
      reason: 'off'
    })
    expect(resolveLaunch).not.toHaveBeenCalled()
    expect(workers).toHaveLength(0)
  })

  it('uses one worker for the answer and keeps two warm for the next requests', async () => {
    const pending = service.complete(request)
    await settle()
    expect(workers).toHaveLength(3)
    expect(workers[0].options).toMatchObject({ model: 'haiku', cwd: '/home' })
    expect(workers[0].options.systemPrompt).toContain('inline code completion engine')
    workers[0].resolveReady()
    workers[0].answer('return a + b\n}')
    await expect(pending).resolves.toEqual({ requestId: 'r1', text: 'return a + b' })
    expect(workers[0].disposeCalls).toBe(1)
    expect(service.warmWorkerCount()).toBe(2)

    const second = service.complete({ ...request, requestId: 'r2' })
    await settle()
    // A warm worker is taken; only one new process is started to refill the pool.
    expect(workers).toHaveLength(4)
    workers[1].resolveReady()
    workers[1].answer('')
    await expect(second).resolves.toEqual({ requestId: 'r2', text: null, reason: 'empty' })
    // The launch was looked up once and reused inside its time to live.
    expect(resolveLaunch).toHaveBeenCalledTimes(1)
  })

  it('cancel aborts the in-flight request', async () => {
    const pending = service.complete(request)
    await settle()
    workers[0].resolveReady()
    await settle()
    service.cancel('r1')
    await expect(pending).resolves.toEqual({ requestId: 'r1', text: null, reason: 'cancelled' })
    expect(workers[0].disposeCalls).toBe(1)
  })

  it('cancel while still warming up returns the untouched process to the pool', async () => {
    const pending = service.complete(request)
    await settle()
    service.cancel('r1')
    await expect(pending).resolves.toMatchObject({ reason: 'cancelled' })
    expect(workers[0].disposeCalls).toBe(0)
    expect(service.warmWorkerCount()).toBe(2)
    // The next request reuses it instead of spawning.
    void service.complete({ ...request, requestId: 'r2' })
    await settle()
    expect(workers).toHaveLength(4)
  })

  it('cancel before the launch is resolved spawns nothing', async () => {
    const pending = service.complete(request)
    service.cancel('r1')
    await expect(pending).resolves.toMatchObject({ reason: 'cancelled' })
    expect(workers).toHaveLength(0)
  })

  it('drops the warm workers after the idle period, and at once when released', async () => {
    const pending = service.complete(request)
    await settle()
    workers[0].resolveReady()
    workers[0].answer('x')
    await pending
    expect(service.warmWorkerCount()).toBe(2)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(service.warmWorkerCount()).toBe(0)
    expect(workers[1].disposeCalls).toBe(1)
    expect(workers[2].disposeCalls).toBe(1)

    const next = service.complete({ ...request, requestId: 'r2' })
    await settle()
    workers[3].resolveReady()
    workers[3].answer('y')
    await next
    expect(service.warmWorkerCount()).toBe(2)
    service.releaseWarm()
    expect(service.warmWorkerCount()).toBe(0)
  })

  it('gives up on a process that never becomes ready', async () => {
    const pending = service.complete(request)
    await vi.advanceTimersByTimeAsync(15_000)
    await expect(pending).resolves.toMatchObject({ requestId: 'r1', reason: 'error' })
    expect(workers[0].disposeCalls).toBe(1)
  })

  it('discards warm processes started for another account once the launch is reread', async () => {
    const first = service.complete(request)
    await settle()
    workers[0].resolveReady()
    workers[0].answer('x')
    await first
    expect(service.warmWorkerCount()).toBe(2)
    fingerprint = 'account-b'
    await vi.advanceTimersByTimeAsync(5_000)
    const second = service.complete({ ...request, requestId: 'r2' })
    await settle()
    expect(resolveLaunch).toHaveBeenCalledTimes(2)
    // Both stale warm workers are dropped; a fresh one answers and two more are kept warm.
    expect(workers[1].disposeCalls).toBe(1)
    expect(workers[2].disposeCalls).toBe(1)
    expect(workers).toHaveLength(6)
    workers[3].resolveReady()
    workers[3].answer('y')
    await expect(second).resolves.toEqual({ requestId: 'r2', text: 'y' })
  })

  it('reports a failed claude lookup and retries it on the next request', async () => {
    resolveLaunch.mockRejectedValueOnce(new Error('claude not found'))
    await expect(service.complete(request)).resolves.toEqual({
      requestId: 'r1',
      text: null,
      reason: 'error',
      error: 'claude not found'
    })
    expect(workers).toHaveLength(0)
    void service.complete({ ...request, requestId: 'r2' })
    await settle()
    expect(resolveLaunch).toHaveBeenCalledTimes(2)
    expect(workers).toHaveLength(3)
  })

  it('reports a worker failure as an error response', async () => {
    failNextRun = true
    const pending = service.complete(request)
    await settle()
    workers[0].resolveReady()
    await expect(pending).resolves.toEqual({
      requestId: 'r1',
      text: null,
      reason: 'error',
      error: 'boom'
    })
    expect(workers[0].disposeCalls).toBe(1)
  })

  it('dispose ends warm and in-flight work', async () => {
    const pending = service.complete(request)
    await settle()
    service.dispose()
    await expect(pending).resolves.toMatchObject({ reason: 'cancelled' })
    expect(service.warmWorkerCount()).toBe(0)
    expect(workers.map((worker) => worker.disposeCalls)).toEqual([1, 1, 1])
  })
})
