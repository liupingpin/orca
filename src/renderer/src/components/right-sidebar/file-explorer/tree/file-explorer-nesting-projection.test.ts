import { describe, expect, it } from 'vitest'
import type { TreeNode } from './file-explorer-types'
import { createVisibleFileExplorerRowProjection } from './useFileExplorerVisibleRowProjection'
import { resolveFileExplorerNavigationTarget } from '../selection/file-explorer-keyboard-navigation'
import {
  DEFAULT_FILE_NESTING_PATTERNS,
  compileFileNestingPatterns
} from '../../../../../../shared/file-listing/file-nesting-patterns'

function row(relativePath: string, isDirectory = false): TreeNode {
  return {
    name: relativePath.split('/').at(-1) ?? relativePath,
    path: `/repo/${relativePath}`,
    relativePath,
    isDirectory,
    depth: relativePath.split('/').length - 1
  }
}

const RULES = compileFileNestingPatterns(DEFAULT_FILE_NESTING_PATTERNS)
const ROOT_ROWS = [row('pkg', true), row('foo.go'), row('foo_test.go'), row('main_test.go')]

function project(expandedParents: string[] = []) {
  return createVisibleFileExplorerRowProjection(
    {
      dirCache: {
        '/repo': { children: ROOT_ROWS },
        '/repo/pkg': { children: [row('pkg/a.go'), row('pkg/a_test.go')] }
      },
      expanded: new Set(['/repo/pkg']),
      worktreePath: '/repo'
    },
    {
      ignoredSet: new Set(),
      showDotfiles: true,
      showGitIgnoredFiles: true,
      compactFolders: false,
      nesting: { rules: RULES, expandedParents: new Set(expandedParents) }
    }
  )
}

describe('file explorer nesting projection', () => {
  it('hides nested files under a collapsed parent and remembers their parent', () => {
    const projection = project()
    expect(projection.getOrderedPaths()).toEqual([
      '/repo/pkg',
      '/repo/pkg/a.go',
      '/repo/foo.go',
      '/repo/main_test.go'
    ])
    expect(projection.getRowByPath('/repo/foo.go')?.nestedChildCount).toBe(1)
    expect(projection.getCollapsedNestParentPath('/repo/foo_test.go')).toBe('/repo/foo.go')
    expect(projection.getCollapsedNestParentPath('/repo/main_test.go')).toBeNull()
  })

  it('shows nested files one level deeper under an expanded parent', () => {
    const projection = project(['/repo/foo.go'])
    expect(projection.getOrderedPaths()).toEqual([
      '/repo/pkg',
      '/repo/pkg/a.go',
      '/repo/foo.go',
      '/repo/foo_test.go',
      '/repo/main_test.go'
    ])
    const parentIndex = projection.getIndexByPath('/repo/foo.go')!
    expect(projection.getRowByPath('/repo/foo_test.go')).toMatchObject({
      depth: 1,
      isNestedChild: true
    })
    expect(projection.getFirstChildIndex(parentIndex)).toBe(parentIndex + 1)
    expect(projection.getParentIndex(parentIndex + 1)).toBe(parentIndex)
  })

  it('groups only visible siblings', () => {
    const projection = createVisibleFileExplorerRowProjection(
      {
        dirCache: { '/repo': { children: [row('foo.go'), row('foo_test.go')] } },
        expanded: new Set(),
        worktreePath: '/repo'
      },
      {
        ignoredSet: new Set(['foo_test.go']),
        showDotfiles: true,
        showGitIgnoredFiles: false,
        compactFolders: false,
        nesting: { rules: RULES, expandedParents: new Set() }
      }
    )
    expect(projection.getOrderedPaths()).toEqual(['/repo/foo.go'])
    expect(projection.getRowByPath('/repo/foo.go')?.nestedChildCount).toBeUndefined()
  })

  it('lists files flat when nesting is off', () => {
    const projection = createVisibleFileExplorerRowProjection(
      {
        dirCache: { '/repo': { children: [row('foo.go'), row('foo_test.go')] } },
        expanded: new Set(),
        worktreePath: '/repo'
      },
      {
        ignoredSet: new Set(),
        showDotfiles: true,
        showGitIgnoredFiles: true,
        compactFolders: false
      }
    )
    expect(projection.getOrderedPaths()).toEqual(['/repo/foo.go', '/repo/foo_test.go'])
  })

  it('expands and collapses a nest parent from the keyboard', () => {
    const collapsed = project()
    const parentIndex = collapsed.getIndexByPath('/repo/foo.go')!
    const args = { currentIndex: parentIndex, total: collapsed.getVisibleCount() }
    expect(
      resolveFileExplorerNavigationTarget({
        ...args,
        key: 'ArrowRight',
        rowProjection: collapsed,
        isExpanded: () => false
      })
    ).toEqual({ type: 'toggle-expand', currentIndex: parentIndex, dirPath: '/repo/foo.go' })

    const expanded = project(['/repo/foo.go'])
    const isExpanded = (path: string): boolean => path === '/repo/foo.go'
    expect(
      resolveFileExplorerNavigationTarget({
        ...args,
        key: 'ArrowRight',
        rowProjection: expanded,
        isExpanded
      })
    ).toEqual({ type: 'move', targetIndex: parentIndex + 1 })
    expect(
      resolveFileExplorerNavigationTarget({
        ...args,
        key: 'ArrowLeft',
        rowProjection: expanded,
        isExpanded
      })
    ).toEqual({ type: 'toggle-collapse', currentIndex: parentIndex, dirPath: '/repo/foo.go' })
  })
})
