import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { Tab, TabGroup } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { isEditorTabContentType } from '@/store/slices/editor/tabs/editor-tab-content-type'

/**
 * The source file a side preview should show, given the pane beside it. Null means "leave the
 * preview alone", never "clear it": closing or blanking the pane when the editor moves to a
 * non-Markdown file, a diff or an empty tab would undo the split the user arranged.
 */
export function resolveMarkdownPreviewFollowTarget(input: {
  sourceGroup: TabGroup | null | undefined
  tabsById: ReadonlyMap<string, Tab>
  openFilesById: ReadonlyMap<string, OpenFile>
}): string | null {
  const activeTabId = input.sourceGroup?.activeTabId
  const tab = activeTabId ? input.tabsById.get(activeTabId) : undefined
  if (!tab || !isEditorTabContentType(tab.contentType)) {
    return null
  }
  const file = input.openFilesById.get(tab.entityId)
  // Mirrors canOpenMarkdownPreview: only a Markdown document being edited has a preview.
  return file && file.mode === 'edit' && file.language === 'markdown' ? file.id : null
}
