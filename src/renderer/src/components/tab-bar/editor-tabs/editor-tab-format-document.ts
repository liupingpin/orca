import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { acquireEditorFileOperation } from '@/lib/editor/file-operations/editor-file-operation-owner'
import { editorModelRegistry } from '@/lib/editor/monaco/editor-model-registry'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import {
  getRelativePathInsideWorktree,
  withSshMutationExpectation
} from '@/runtime/files/runtime-file-routing'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { assertRemoteWriteFitsOneRequest } from '@/runtime/files/mutations/runtime-file-mutation-client'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import type { EditorFormatResult } from '../../../../../shared/editor/formatting/editor-formatter'
import { editorTabModelUri } from '@/components/editor/save/queue/editor-code-view-tab'
import { flushEditorViewsForSave } from '@/components/editor/save/flush/editor-pending-flush'
import { readDisk } from '@/components/editor/external-changes/reload-from-disk/editor-reload-tab-state'
import {
  detectDocumentIndentation,
  formatInProcessDocument,
  inProcessFormatterFor,
  type DocumentIndentation
} from '@/components/editor/save/transforms/in-process-document-formatters'

function editorModelOf(file: OpenFile) {
  const registry = editorModelRegistry.get()
  const model = registry?.editor.getModel(
    registry.Uri.parse(editorTabModelUri(useAppStore.getState(), file, registry.Uri))
  )
  return model && !model.isDisposed() ? model : null
}

/** The text the user sees: the draft, else the editor model, else the file as saved. */
async function readBufferText(file: OpenFile): Promise<string | null> {
  const draft = useAppStore.getState().editorDrafts[file.id]
  if (draft !== undefined) {
    return draft
  }
  const model = editorModelOf(file)
  if (model) {
    return model.getValue()
  }
  const disk = await readDisk(useAppStore.getState(), file, false)
  return disk.isBinary ? null : disk.content
}

/** The model's own indentation (what the user set or Monaco detected), never a fixed 2 spaces. */
function indentationOf(file: OpenFile, text: string): DocumentIndentation {
  const options = editorModelOf(file)?.getOptions()
  return options
    ? { tabSize: options.tabSize, insertSpaces: options.insertSpaces }
    : detectDocumentIndentation(text)
}

/**
 * "Format Document" for one editor tab. Formats the live buffer rather than the file on disk, so
 * nothing is saved first: the project's formatter command when it applies to this file, else
 * the in-process JSON / YAML formatter. The result lands as an unsaved edit.
 */
export async function runEditorTabFormatDocument(fileId: string): Promise<void> {
  const file = useAppStore.getState().openFiles.find((candidate) => candidate.id === fileId)
  if (!file || file.mode !== 'edit' || file.readOnly === true) {
    return
  }
  try {
    const operation = acquireEditorFileOperation(useAppStore.getState, file)
    await flushEditorViewsForSave(useAppStore.getState, fileId)
    const before = await readBufferText(file)
    if (before === null) {
      return
    }
    // Widened so the pairing revision reads as optional, as the save pipeline passes it.
    const context: RuntimeFileOperationArgs = operation.mutationContext()
    const relativePath = getRelativePathInsideWorktree(context.worktreePath, file.filePath)
    let formatted: string | null = null
    if (relativePath !== null && context.worktreeId) {
      if (context.target.kind === 'environment') {
        assertRemoteWriteFitsOneRequest(before)
      }
      const result = await callRuntimeRpc<EditorFormatResult>(
        context.target,
        'files.formatText',
        withSshMutationExpectation(context, {
          worktree: toRuntimeWorktreeSelector(context.worktreeId),
          relativePath,
          content: before
        }),
        {
          timeoutMs: 15_000,
          expectedEnvironmentPairingRevision: context.expectedEnvironmentPairingRevision,
          beforeSend: operation.assertAuthorityCurrent
        }
      )
      operation.assertCurrent()
      formatted = result.kind === 'formatted' ? result.text : null
    }
    if (formatted === null) {
      const kind = inProcessFormatterFor(file.filePath)
      if (!kind) {
        toast.info(
          translate(
            'components.editor.formatDocument.noFormatter',
            'No formatter for this file. Set a formatter command in Settings > Projects.'
          )
        )
        return
      }
      formatted = formatInProcessDocument(kind, before, indentationOf(file, before))
    }
    if (formatted === before) {
      return
    }
    // Why: the formatter awaited a host; typing that arrived meanwhile belongs to the user.
    await flushEditorViewsForSave(useAppStore.getState, fileId)
    if ((await readBufferText(file)) !== before) {
      return
    }
    const state = useAppStore.getState()
    state.setEditorDraft(fileId, formatted)
    state.markFileDirty(fileId, true)
  } catch (error) {
    toast.error(
      translate(
        'components.editor.formatDocument.failed',
        'Could not format {{file}}: {{reason}}',
        {
          file: file.relativePath,
          reason: error instanceof Error ? error.message : String(error)
        }
      ),
      { id: `format-document:${file.id}` }
    )
  }
}
