import { useCallback, useLayoutEffect, useState, type RefObject } from 'react'
import {
  setWithLRU,
  tableScrollPositionCache,
  type TableScrollPosition
} from '@/components/editor/model-lifetime/retention/editor-view-state-cache'

const PERSIST_THROTTLE_MS = 150

// Which 500k-row window a huge CSV was showing; scroll offsets are only meaningful inside it.
const rowWindowCache = new Map<string, number>()

/** The remembered row window and the scroll position saved inside it. */
export function useCsvGridScroll(
  key: string,
  maxWindowStart: number
): {
  windowStart: number
  setWindowStart: (start: number) => void
  windowScrollKey: string
  savedScroll: TableScrollPosition | undefined
} {
  const [requestedWindowStart, updateWindow] = useState(() => rowWindowCache.get(key) ?? 0)
  const setWindowStart = useCallback(
    (start: number) => {
      setWithLRU(rowWindowCache, key, start)
      updateWindow(start)
    },
    [key]
  )
  const windowStart = Math.min(requestedWindowStart, maxWindowStart)
  const windowScrollKey = windowStart === 0 ? key : `${key}:rows:${windowStart}`
  return {
    windowStart,
    setWindowStart,
    windowScrollKey,
    savedScroll: tableScrollPositionCache.get(windowScrollKey)
  }
}

/** Persist and restore both scroll axes across unmounts; wide files make scrollLeft as important as scrollTop. */
export function useCsvGridScrollRestoration(
  scrollRef: RefObject<HTMLElement | null>,
  scrollKey: string
): void {
  useLayoutEffect(() => {
    const container = scrollRef.current
    if (!container) {
      return
    }
    const persist = (): void => {
      setWithLRU(tableScrollPositionCache, scrollKey, {
        top: container.scrollTop,
        left: container.scrollLeft
      })
    }
    let throttleTimer: ReturnType<typeof setTimeout> | null = null
    const onScroll = (): void => {
      if (throttleTimer !== null) {
        clearTimeout(throttleTimer)
      }
      throttleTimer = setTimeout(() => {
        persist()
        throttleTimer = null
      }, PERSIST_THROTTLE_MS)
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      // A StrictMode double-mount or a tab closed mid-load must not overwrite a real position with zeros.
      if (
        container.scrollWidth > container.clientWidth ||
        container.scrollHeight > container.clientHeight ||
        container.scrollLeft > 0 ||
        container.scrollTop > 0
      ) {
        persist()
      }
      if (throttleTimer !== null) {
        clearTimeout(throttleTimer)
      }
      container.removeEventListener('scroll', onScroll)
    }
  }, [scrollRef, scrollKey])

  useLayoutEffect(() => {
    const container = scrollRef.current
    const saved = tableScrollPositionCache.get(scrollKey)
    if (!container || saved === undefined) {
      return
    }
    container.scrollTop = saved.top
    container.scrollLeft = saved.left
  }, [scrollRef, scrollKey])
}
