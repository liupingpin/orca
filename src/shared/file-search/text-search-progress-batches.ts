import type { SearchFileResult } from './code-search-types'
import { createLeadingTrailingThrottle } from '../concurrency/leading-trailing-throttle'
import { normalizeSearchFileResult } from './search-match-count'

export const SEARCH_PROGRESS_INTERVAL_MS = 100

/** Streams completed search files while a search runs; each file is sent at most once. */
export class TextSearchProgressBatches {
  private readonly handled = new Set<SearchFileResult>()
  private queue: SearchFileResult[] = []
  private readonly throttle = createLeadingTrailingThrottle(SEARCH_PROGRESS_INTERVAL_MS, () =>
    this.sendQueue()
  )

  constructor(private readonly onBatch: (files: SearchFileResult[]) => void) {}

  fileCompleted(file: SearchFileResult): void {
    if (this.enqueue(file)) {
      this.throttle.schedule()
    }
  }

  /** Sends queued files plus any file never reported complete (cut off by the cap or timeout). */
  finish(allFiles: Iterable<SearchFileResult>): void {
    for (const file of allFiles) {
      this.enqueue(file)
    }
    this.throttle.flush()
  }

  /** Drops queued files; a failed or cancelled search has no trustworthy partial list. */
  dispose(): void {
    this.queue = []
    this.throttle.cancel()
  }

  private enqueue(file: SearchFileResult): boolean {
    if (this.handled.has(file) || file.matches.length === 0) {
      return false
    }
    this.handled.add(file)
    this.queue.push(file)
    return true
  }

  private sendQueue(): void {
    if (this.queue.length === 0) {
      return
    }
    const batch = this.queue
    this.queue = []
    this.onBatch(batch.map(normalizeSearchFileResult))
  }
}
