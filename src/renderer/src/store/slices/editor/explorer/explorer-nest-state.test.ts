import { describe, expect, it } from 'vitest'
import { createEditorStore } from '../editor-slice-test-harness'

describe('explorer file-nesting expansion state', () => {
  it('toggles nest parents without touching expanded folders', () => {
    const store = createEditorStore()
    store.getState().toggleDir('wt', '/repo/pkg')
    store.getState().toggleNestParent('wt', '/repo/foo.go')

    expect([...store.getState().expandedNestParents.wt]).toEqual(['/repo/foo.go'])
    expect([...store.getState().expandedDirs.wt]).toEqual(['/repo/pkg'])

    store.getState().toggleNestParent('wt', '/repo/foo.go')
    expect(store.getState().expandedNestParents.wt.size).toBe(0)
  })

  it('expandNestParent is a no-op when already expanded', () => {
    const store = createEditorStore()
    store.getState().expandNestParent('wt', '/repo/foo.go')
    const before = store.getState()
    store.getState().expandNestParent('wt', '/repo/foo.go')
    expect(store.getState()).toBe(before)
  })

  it('collapsing a folder subtree collapses nest parents inside it only', () => {
    const store = createEditorStore()
    store.getState().toggleDir('wt', '/repo/pkg')
    store.getState().expandNestParent('wt', '/repo/pkg/a.go')
    store.getState().expandNestParent('wt', '/repo/foo.go')
    store.getState().collapseDirSubtree('wt', '/repo/pkg')
    expect([...store.getState().expandedNestParents.wt]).toEqual(['/repo/foo.go'])
    expect(store.getState().expandedDirs.wt.size).toBe(0)
  })

  it('collapse all also collapses nest parents', () => {
    const store = createEditorStore()
    store.getState().expandNestParent('wt', '/repo/foo.go')
    store.getState().collapseAllDirs('wt')
    expect(store.getState().expandedNestParents.wt.size).toBe(0)
  })
})
