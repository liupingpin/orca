export type LeadingTrailingThrottle = {
  schedule: () => void
  /** Runs now and drops any pending trailing run. */
  flush: () => void
  cancel: () => void
}

/** Runs at once when idle; calls inside the interval coalesce into one trailing run. */
export function createLeadingTrailingThrottle(
  intervalMs: number,
  run: () => void
): LeadingTrailingThrottle {
  let lastRunAt = Number.NEGATIVE_INFINITY
  let timer: ReturnType<typeof setTimeout> | null = null

  const cancel = (): void => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  const flush = (): void => {
    cancel()
    lastRunAt = Date.now()
    run()
  }

  return {
    schedule: () => {
      if (timer) {
        return
      }
      const wait = intervalMs - (Date.now() - lastRunAt)
      if (wait <= 0) {
        flush()
        return
      }
      timer = setTimeout(flush, wait)
    },
    flush,
    cancel
  }
}
