import type { GitFileStatus } from '../../../../../shared/git/status/git-status-types'
import { STATUS_COLORS } from '../../../lib/source-control/paths/git-path-decoration'

/**
 * Modified reads in the change gutter's blue so a tab matches the bars inside it (JetBrains
 * convention); the file tree keeps the amber decoration colour. See docs/styleguide/color.md.
 */
export function getEditorTabStatusColor(status: GitFileStatus): string {
  return status === 'modified' ? 'var(--editor-gutter-modified)' : STATUS_COLORS[status]
}
