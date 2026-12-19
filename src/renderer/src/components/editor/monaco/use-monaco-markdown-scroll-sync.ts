import { useEffect } from 'react'
import type { editor } from 'monaco-editor'
import { markdownScrollSync } from '../markdown-preview/viewport/markdown-scroll-sync'

// monaco's ScrollType.Immediate; the enum is a runtime value this type-only import cannot reach.
const MONACO_SCROLL_TYPE_IMMEDIATE = 1

/**
 * Publishes a Markdown editor's top visible line to a side preview of the same file, and
 * follows that preview when it is the one scrolled. With no preview open there is no peer, so
 * publishing is a lookup that finds nothing.
 */
export function useMonacoMarkdownScrollSync(
  editorInstance: editor.IStandaloneCodeEditor | null,
  fileId: string,
  language: string
): void {
  useEffect(() => {
    if (!editorInstance || language !== 'markdown') {
      return
    }
    const unregister = markdownScrollSync.registerPeer(fileId, 'editor', {
      revealLine: (line) => {
        // Why Immediate: a smooth animation keeps emitting scroll events past the echo guard.
        editorInstance.setScrollTop(
          editorInstance.getTopForLineNumber(line),
          MONACO_SCROLL_TYPE_IMMEDIATE
        )
      }
    })
    const scrollSub = editorInstance.onDidScrollChange((event) => {
      if (!event.scrollTopChanged) {
        return
      }
      const visible = editorInstance.getVisibleRanges()
      if (visible.length > 0) {
        markdownScrollSync.publishLine(fileId, 'editor', visible[0].startLineNumber)
      }
    })
    return () => {
      scrollSub.dispose()
      unregister()
    }
  }, [editorInstance, fileId, language])
}
