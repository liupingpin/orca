import type { EditorInlineCompletionSettings } from '../../shared/editor/inline-completion/editor-inline-completion-settings'
import {
  getInlineCompletionMode,
  type InlineCompletionRequest,
  type InlineCompletionResponse
} from '../../shared/editor/inline-completion/inline-completion-types'
import {
  abortError,
  createClaudeCompletionWorker,
  isAbortError,
  type CompletionWorker,
  type CompletionWorkerOptions
} from './claude-completion-worker'
import {
  INLINE_COMPLETION_SYSTEM_PROMPT,
  buildInlineCompletionUserPrompt,
  postProcessCompletion
} from './inline-completion-prompt'

/** A warm process is ~150MB of idle RAM; drop them once the user has clearly stopped. */
const DEFAULT_IDLE_MS = 3 * 60_000
/**
 * Two, not one: a keystroke cancels an in-flight answer and immediately asks again, and with
 * a single spare that second ask waits ~2s for a cold process. The second spare absorbs it.
 */
export const INLINE_COMPLETION_WARM_POOL_SIZE = 2
/** A CLI stuck in its handshake (login prompt, dead network) must not pin a request forever. */
const READY_TIMEOUT_MS = 15_000
/** Command lookup and account preparation are reread this often, not on every keystroke. */
const DEFAULT_LAUNCH_TTL_MS = 30_000

/** How to start a completion process; resolved in main from the user's Claude setup. */
export type CompletionLaunch = {
  /** Binary, account and environment; a warm process from another launch is discarded. */
  fingerprint: string
  /** Fresh per process: each one needs its own spawner. */
  workerOptions: () => Omit<CompletionWorkerOptions, 'systemPrompt'>
}

export type InlineCompletionServiceDeps = {
  getSettings: () => EditorInlineCompletionSettings | null
  resolveLaunch: () => Promise<CompletionLaunch>
  createWorker?: (options: CompletionWorkerOptions) => CompletionWorker
  idleMs?: number
  launchTtlMs?: number
  now?: () => number
}

type WarmWorker = {
  worker: CompletionWorker
  fingerprint: string
}

export class InlineCompletionService {
  private warm: WarmWorker[] = []
  private readonly inflight = new Map<string, AbortController>()
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private launch: { value: Promise<CompletionLaunch>; resolvedAt: number } | null = null
  private disposed = false
  private readonly createWorker: (options: CompletionWorkerOptions) => CompletionWorker
  private readonly idleMs: number
  private readonly launchTtlMs: number
  private readonly now: () => number

  constructor(private readonly deps: InlineCompletionServiceDeps) {
    this.createWorker = deps.createWorker ?? createClaudeCompletionWorker
    this.idleMs = deps.idleMs ?? DEFAULT_IDLE_MS
    this.launchTtlMs = deps.launchTtlMs ?? DEFAULT_LAUNCH_TTL_MS
    this.now = deps.now ?? Date.now
  }

  async complete(request: InlineCompletionRequest): Promise<InlineCompletionResponse> {
    const { requestId } = request
    if (getInlineCompletionMode(this.deps.getSettings()) === 'off') {
      return { requestId, text: null, reason: 'off' }
    }
    const controller = new AbortController()
    this.inflight.set(requestId, controller)
    let taken: WarmWorker | null = null
    let cancelled = false
    const startedAt = Date.now()
    let readyAt = startedAt
    let outcome = 'ok'
    try {
      const launch = await abortable(this.currentLaunch(), controller.signal, READY_TIMEOUT_MS)
      taken = this.takeWorker(launch)
      this.prewarm(launch)
      await abortable(taken.worker.ready, controller.signal, READY_TIMEOUT_MS)
      readyAt = Date.now()
      const raw = await taken.worker.run(
        buildInlineCompletionUserPrompt(request),
        controller.signal
      )
      const text = postProcessCompletion(raw, request)
      if (text.length === 0) {
        outcome = 'empty'
        return { requestId, text: null, reason: 'empty' }
      }
      return { requestId, text }
    } catch (error) {
      if (isAbortError(error)) {
        cancelled = true
        outcome = 'cancelled'
        return { requestId, text: null, reason: 'cancelled' }
      }
      const message = error instanceof Error ? error.message : String(error)
      outcome = `error: ${message}`
      return { requestId, text: null, reason: 'error', error: message }
    } finally {
      // One line per completion: where the wait went is the first thing a slowness report needs.
      const finishedAt = Date.now()
      console.info(
        `[inline-completion] ${requestId} ${outcome} warmWait=${readyAt - startedAt}ms model=${finishedAt - readyAt}ms total=${finishedAt - startedAt}ms warm=${this.warmWorkerCount()}`
      )
      if (taken) {
        this.release(taken, cancelled)
      }
      this.inflight.delete(requestId)
      this.scheduleIdleDisposal()
    }
  }

  cancel(requestId: string): void {
    this.inflight.get(requestId)?.abort()
  }

  /** Ends every warm process now, e.g. when completions are switched off. */
  releaseWarm(): void {
    this.disposeWarm()
  }

  dispose(): void {
    this.disposed = true
    for (const controller of this.inflight.values()) {
      controller.abort()
    }
    this.inflight.clear()
    this.disposeWarm()
    this.launch = null
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
  }

  /** Test seam: how many processes are kept warm right now. */
  warmWorkerCount(): number {
    return this.warm.filter((entry) => !entry.worker.exited).length
  }

  private currentLaunch(): Promise<CompletionLaunch> {
    const cached = this.launch
    if (cached && this.now() - cached.resolvedAt < this.launchTtlMs) {
      return cached.value
    }
    const value = this.deps.resolveLaunch()
    const entry = { value, resolvedAt: this.now() }
    this.launch = entry
    // A failed lookup (no CLI yet, account mid-switch) is retried by the next request.
    value.catch(() => {
      if (this.launch === entry) {
        this.launch = null
      }
    })
    return value
  }

  // Cancelled before the prompt went out: the process is still pristine, so it goes back
  // to the front of the pool and the newest (least ready) spare makes room for it.
  private release(taken: WarmWorker, cancelled: boolean): void {
    const { worker } = taken
    // After dispose (app quit) nothing goes back: the pool is already empty for good.
    if (cancelled && !worker.used && !worker.exited && !this.disposed) {
      this.warm.unshift(taken)
      while (this.warm.length > INLINE_COMPLETION_WARM_POOL_SIZE) {
        this.warm.pop()?.worker.dispose()
      }
      return
    }
    worker.dispose()
  }

  private takeWorker(launch: CompletionLaunch): WarmWorker {
    // A process from another account or binary would answer as the wrong user.
    const stale = this.warm.filter(
      (entry) => entry.fingerprint !== launch.fingerprint || entry.worker.exited
    )
    for (const entry of stale) {
      entry.worker.dispose()
    }
    this.warm = this.warm.filter((entry) => !stale.includes(entry))
    return this.warm.shift() ?? this.spawn(launch)
  }

  // The next keystroke pause is seconds away; processes started now are ready by then.
  private prewarm(launch: CompletionLaunch): void {
    while (this.warmWorkerCount() < INLINE_COMPLETION_WARM_POOL_SIZE) {
      this.warm.push(this.spawn(launch))
    }
  }

  private disposeWarm(): void {
    for (const entry of this.warm) {
      entry.worker.dispose()
    }
    this.warm = []
  }

  private spawn(launch: CompletionLaunch): WarmWorker {
    return {
      worker: this.createWorker({
        ...launch.workerOptions(),
        systemPrompt: INLINE_COMPLETION_SYSTEM_PROMPT
      }),
      fingerprint: launch.fingerprint
    }
  }

  private scheduleIdleDisposal(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
    }
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null
      if (this.inflight.size === 0) {
        this.disposeWarm()
      }
    }, this.idleMs)
  }
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal, timeoutMs: number): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(abortError())
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(abortError())
    const timer = setTimeout(
      () => reject(new Error(`claude was not ready after ${timeoutMs}ms`)),
      timeoutMs
    )
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(resolve, reject).finally(() => {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
    })
  })
}
