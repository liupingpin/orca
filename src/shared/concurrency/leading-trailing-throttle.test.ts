import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLeadingTrailingThrottle } from './leading-trailing-throttle'

describe('createLeadingTrailingThrottle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('runs the first call immediately', () => {
    const run = vi.fn()
    createLeadingTrailingThrottle(100, run).schedule()
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('coalesces calls inside the interval into one trailing run', () => {
    const run = vi.fn()
    const throttle = createLeadingTrailingThrottle(100, run)
    throttle.schedule()
    throttle.schedule()
    throttle.schedule()
    vi.advanceTimersByTime(99)
    expect(run).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('runs immediately again once the interval has passed', () => {
    const run = vi.fn()
    const throttle = createLeadingTrailingThrottle(100, run)
    throttle.schedule()
    vi.advanceTimersByTime(100)
    throttle.schedule()
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('flush runs now and drops the pending trailing run', () => {
    const run = vi.fn()
    const throttle = createLeadingTrailingThrottle(100, run)
    throttle.schedule()
    throttle.schedule()
    throttle.flush()
    expect(run).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(200)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('cancel drops the pending trailing run without running', () => {
    const run = vi.fn()
    const throttle = createLeadingTrailingThrottle(100, run)
    throttle.schedule()
    throttle.schedule()
    throttle.cancel()
    vi.advanceTimersByTime(200)
    expect(run).toHaveBeenCalledTimes(1)
  })
})
