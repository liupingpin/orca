import { useEffect, type RefObject } from 'react'
import {
  estimateMarkdownLineOffset,
  findMarkdownLineOffset,
  findTopVisibleMarkdownLine,
  markdownScrollSync,
  type PositionedMarkdownBlock
} from './markdown-scroll-sync'

// Frames to wait for a virtualized preview to render the rows an estimated jump scrolled to.
const ESTIMATE_CORRECTION_FRAMES = 2

/** Measured live: the preview re-lays-out on every edit, so a cached offset lands wrong. */
function readPositionedBlocks(container: HTMLElement): PositionedMarkdownBlock[] {
  const containerTop = container.getBoundingClientRect().top
  const blocks: PositionedMarkdownBlock[] = []
  for (const element of container.querySelectorAll<HTMLElement>('[data-source-line]')) {
    const startLine = Number(element.dataset.sourceLine)
    if (!Number.isFinite(startLine)) {
      continue
    }
    const endLine = Number(element.dataset.sourceEndLine)
    const rect = element.getBoundingClientRect()
    blocks.push({
      startLine,
      endLine: Number.isFinite(endLine) ? Math.max(endLine, startLine) : startLine,
      top: rect.top - containerTop,
      bottom: rect.bottom - containerTop
    })
  }
  return blocks
}

function isLineRendered(blocks: readonly PositionedMarkdownBlock[], line: number): boolean {
  let first = Infinity
  let last = -Infinity
  for (const block of blocks) {
    first = Math.min(first, block.startLine)
    last = Math.max(last, block.endLine)
  }
  return first <= line && line <= last
}

/**
 * Joins a standalone preview tab to its source editor's scroll position. A preview whose editor
 * is not on screen has no peer, so it behaves exactly as before.
 */
export function useMarkdownPreviewScrollSync(
  containerRef: RefObject<HTMLElement | null>,
  sourceFileId: string | null | undefined
): void {
  useEffect(() => {
    const container = containerRef.current
    if (!container || !sourceFileId) {
      return
    }
    let correctionFrame: number | null = null
    const cancelCorrection = (): void => {
      if (correctionFrame !== null) {
        window.cancelAnimationFrame(correctionFrame)
        correctionFrame = null
      }
    }
    const revealLine = (line: number, framesLeft: number): void => {
      const blocks = readPositionedBlocks(container)
      if (isLineRendered(blocks, line)) {
        const offset = findMarkdownLineOffset(blocks, line)
        if (offset !== null) {
          container.scrollTop += offset
        }
        return
      }
      // Why: a large preview only renders rows near the viewport. Jump by the rendered blocks'
      // pixels-per-line, then correct once the virtualizer has drawn the rows landed on.
      const estimate = estimateMarkdownLineOffset(blocks, line)
      if (estimate === null) {
        return
      }
      container.scrollTop += estimate
      if (framesLeft > 0) {
        correctionFrame = window.requestAnimationFrame(() => {
          correctionFrame = null
          revealLine(line, framesLeft - 1)
        })
      }
    }
    const unregister = markdownScrollSync.registerPeer(sourceFileId, 'preview', {
      revealLine: (line) => {
        cancelCorrection()
        revealLine(line, ESTIMATE_CORRECTION_FRAMES)
      }
    })

    // Why: scroll fires per frame; one measurement per frame keeps the rect sweep cheap.
    let publishFrame: number | null = null
    const onScroll = (): void => {
      if (publishFrame !== null) {
        return
      }
      publishFrame = window.requestAnimationFrame(() => {
        publishFrame = null
        const line = findTopVisibleMarkdownLine(readPositionedBlocks(container), 0)
        if (line !== null) {
          markdownScrollSync.publishLine(sourceFileId, 'preview', line)
        }
      })
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      container.removeEventListener('scroll', onScroll)
      if (publishFrame !== null) {
        window.cancelAnimationFrame(publishFrame)
      }
      cancelCorrection()
      unregister()
    }
  }, [containerRef, sourceFileId])
}
