import type * as Monaco from 'monaco-editor'
import { translate } from '@/i18n/i18n'
import { findGitConflictBlocks } from './monaco-conflict-decorations'

export type ConflictAcceptChoice = 'current' | 'incoming' | 'both'

type ConflictBlock = ReturnType<typeof findGitConflictBlocks>[number]

/** Lines that replace a block; the diff3 base is the ancestor, not a side, so it never survives. */
export function chooseConflictBlockLines(
  lines: readonly string[],
  block: ConflictBlock,
  choice: ConflictAcceptChoice
): string[] {
  // Block lines are 1-based; slice() takes 0-based [start, end).
  const current = lines.slice(block.startLine, (block.baseLine ?? block.separatorLine) - 1)
  const incoming = lines.slice(block.separatorLine, block.endLine - 1)
  if (choice === 'current') {
    return current
  }
  if (choice === 'incoming') {
    return incoming
  }
  return [...current, ...incoming]
}

/** The edit that resolves one block; mid-file it swallows the end marker's newline, at EOF there is none. */
export function buildConflictAcceptEdit(
  lines: readonly string[],
  block: ConflictBlock,
  choice: ConflictAcceptChoice,
  eol: string
): { range: Monaco.IRange; text: string } {
  const body = chooseConflictBlockLines(lines, block, choice).join(eol)
  const lastLine = block.endLine >= lines.length
  if (lastLine) {
    return {
      range: {
        startLineNumber: block.startLine,
        startColumn: 1,
        endLineNumber: block.endLine,
        endColumn: lines[block.endLine - 1].length + 1
      },
      text: body
    }
  }
  return {
    range: {
      startLineNumber: block.startLine,
      startColumn: 1,
      endLineNumber: block.endLine + 1,
      endColumn: 1
    },
    text: body.length > 0 ? `${body}${eol}` : ''
  }
}

function applyChoice(
  ed: Monaco.editor.ICodeEditor,
  blockIndex: number,
  choice: ConflictAcceptChoice
): void {
  const model = ed.getModel()
  if (!model) {
    return
  }
  // Re-find blocks at click time so earlier resolutions renumber later ones.
  const block = findGitConflictBlocks(model.getValue())[blockIndex]
  if (!block) {
    return
  }
  const edit = buildConflictAcceptEdit(model.getLinesContent(), block, choice, model.getEOL())
  // executeEdits keeps the change on the undo stack and leaves the cursor alone.
  ed.executeEdits('orca-conflict-accept', [edit])
}

function localizedChoices(): { title: string; choice: ConflictAcceptChoice }[] {
  return [
    { title: translate('editor.conflict.acceptCurrent', 'Accept current'), choice: 'current' },
    { title: translate('editor.conflict.acceptIncoming', 'Accept incoming'), choice: 'incoming' },
    { title: translate('editor.conflict.acceptBoth', 'Accept both'), choice: 'both' }
  ]
}

/** Code lenses above each `<<<<<<<` line; the provider is global, so it answers only for this editor's model. */
export function registerConflictAcceptCodeLenses(
  monaco: typeof Monaco,
  ed: Monaco.editor.IStandaloneCodeEditor
): Monaco.IDisposable {
  const commandId = ed.addCommand(
    0,
    (_accessor: unknown, blockIndex: number, choice: ConflictAcceptChoice) =>
      applyChoice(ed, blockIndex, choice)
  )
  if (!commandId) {
    return { dispose: () => undefined }
  }
  return monaco.languages.registerCodeLensProvider('*', {
    provideCodeLenses: (model) => {
      if (model !== ed.getModel()) {
        return { lenses: [], dispose: () => undefined }
      }
      const choices = localizedChoices()
      const lenses = findGitConflictBlocks(model.getValue()).flatMap((block, index) =>
        choices.map(({ title, choice }) => ({
          range: {
            startLineNumber: block.startLine,
            startColumn: 1,
            endLineNumber: block.startLine,
            endColumn: 1
          },
          command: { id: commandId, title, arguments: [index, choice] }
        }))
      )
      return { lenses, dispose: () => undefined }
    },
    resolveCodeLens: (_model, codeLens) => codeLens
  })
}
