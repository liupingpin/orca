import { describe, expect, it } from 'vitest'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { canRevealEditorFileInWorkspace } from './editor-header-workspace-reveal'

function file(overrides: Partial<OpenFile> = {}): OpenFile {
  return {
    id: '/repo/file.ts',
    filePath: '/repo/file.ts',
    relativePath: 'file.ts',
    worktreeId: 'repo::/repo',
    language: 'typescript',
    isDirty: false,
    mode: 'edit',
    ...overrides
  }
}

describe('canRevealEditorFileInWorkspace', () => {
  it('reveals tabs that name one file inside the worktree', () => {
    expect(canRevealEditorFileInWorkspace(file())).toBe(true)
    expect(canRevealEditorFileInWorkspace(file({ mode: 'markdown-preview' }))).toBe(true)
    expect(canRevealEditorFileInWorkspace(file({ mode: 'diff', diffSource: 'unstaged' }))).toBe(
      true
    )
  })

  // These tabs' filePath is the worktree root, a synthetic id, or outside the explorer tree.
  it('skips tabs without a single explorer row', () => {
    expect(canRevealEditorFileInWorkspace(file({ mode: 'diff', diffSource: 'combined-all' }))).toBe(
      false
    )
    expect(canRevealEditorFileInWorkspace(file({ mode: 'conflict-review' }))).toBe(false)
    expect(canRevealEditorFileInWorkspace(file({ mode: 'check-details' }))).toBe(false)
    expect(canRevealEditorFileInWorkspace(file({ externalSshTargetId: 'ssh-1' }))).toBe(false)
  })
})
