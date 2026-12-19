import type { editor } from 'monaco-editor'
import type { GitGutterHunk } from './git-gutter-line-diff'

const BASE_CLASS = 'orca-git-gutter'

type GitGutterMarkKind = GitGutterHunk['kind']

// Why: the overview ruler paints on a canvas, which cannot read CSS variables, so these mirror the
// --editor-gutter-* tokens in main.css (light / dark) at the reduced alpha VS Code uses there.
const OVERVIEW_RULER_COLORS: Record<GitGutterMarkKind, { color: string; darkColor: string }> = {
  added: { color: '#587c0c99', darkColor: '#81b88b99' },
  modified: { color: '#1b81a899', darkColor: '#4aa8d899' },
  deleted: { color: '#ad070799', darkColor: '#c74e3999' }
}
// Monaco's OverviewRulerLane.Left; the enum is runtime-only and this module stays type-only.
const OVERVIEW_RULER_LANE_LEFT = 1

function wholeLineDecoration(
  startLineNumber: number,
  endLineNumber: number,
  kind: GitGutterMarkKind,
  className: string
): editor.IModelDeltaDecoration {
  return {
    range: { startLineNumber, startColumn: 1, endLineNumber, endColumn: 1 },
    options: {
      isWholeLine: true,
      linesDecorationsClassName: className,
      overviewRuler: { ...OVERVIEW_RULER_COLORS[kind], position: OVERVIEW_RULER_LANE_LEFT }
    }
  }
}

export function buildGitGutterDecorations(
  hunks: readonly GitGutterHunk[]
): editor.IModelDeltaDecoration[] {
  return hunks.flatMap((hunk) => {
    if (hunk.kind === 'deleted') {
      // Why: the wedge sits between two lines, so it rides the bottom edge of the line above —
      // except at the top of the file, where there is no line above to hang it on.
      const anchorsAboveFirstLine = hunk.afterLine <= 0
      const className = anchorsAboveFirstLine
        ? `${BASE_CLASS} ${BASE_CLASS}-deleted ${BASE_CLASS}-deleted-top`
        : `${BASE_CLASS} ${BASE_CLASS}-deleted`
      const line = anchorsAboveFirstLine ? 1 : hunk.afterLine
      return [wholeLineDecoration(line, line, 'deleted', className)]
    }
    if (hunk.startLine < 1 || hunk.endLine < hunk.startLine) {
      return []
    }
    return [
      wholeLineDecoration(
        hunk.startLine,
        hunk.endLine,
        hunk.kind,
        `${BASE_CLASS} ${BASE_CLASS}-${hunk.kind}`
      )
    ]
  })
}
