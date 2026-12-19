import { describe, expect, it } from 'vitest'
import type { TabGroupLayoutNode } from '../../../shared/workspace-layout/tab-groups/tab-types'
import {
  findSideGroupId,
  resolveGroupIdForTab,
  resolveSideGroupPlacement,
  resolveSideGroupSourceId
} from './side-group-placement'

const leaf = (groupId: string): TabGroupLayoutNode => ({ type: 'leaf', groupId })
const split = (
  direction: 'horizontal' | 'vertical',
  first: TabGroupLayoutNode,
  second: TabGroupLayoutNode
): TabGroupLayoutNode => ({ type: 'split', direction, first, second })

describe('resolveSideGroupSourceId', () => {
  it('prefers the requested group, then the focused one, then the first', () => {
    expect(
      resolveSideGroupSourceId({ requestedGroupId: 'a', activeGroupId: 'b', firstGroupId: 'c' })
    ).toBe('a')
    expect(
      resolveSideGroupSourceId({ requestedGroupId: null, activeGroupId: 'b', firstGroupId: 'c' })
    ).toBe('b')
    expect(resolveSideGroupSourceId({ firstGroupId: 'c' })).toBe('c')
    expect(resolveSideGroupSourceId({})).toBeNull()
  })
})

describe('findSideGroupId', () => {
  it('finds nothing beside a lone pane', () => {
    expect(findSideGroupId(leaf('a'), 'a').sideGroupId).toBeNull()
  })

  it('finds the right pane of a horizontal split', () => {
    expect(findSideGroupId(split('horizontal', leaf('a'), leaf('b')), 'a').sideGroupId).toBe('b')
  })

  it('finds the left pane when the source is already on the right', () => {
    expect(findSideGroupId(split('horizontal', leaf('a'), leaf('b')), 'b').sideGroupId).toBe('a')
  })

  it('refuses the pane below a stacked split', () => {
    // Why: this is the whole point of being direction-aware — a plain sibling
    // lookup would answer 'b', putting the preview under the editor.
    expect(findSideGroupId(split('vertical', leaf('a'), leaf('b')), 'a').sideGroupId).toBeNull()
  })

  it('walks outward from a stacked pane to the enclosing column', () => {
    const layout = split('horizontal', split('vertical', leaf('a'), leaf('b')), leaf('c'))

    expect(findSideGroupId(layout, 'a').sideGroupId).toBe('c')
    expect(findSideGroupId(layout, 'b').sideGroupId).toBe('c')
  })

  it('reports a missing source without claiming a side pane', () => {
    const result = findSideGroupId(split('horizontal', leaf('a'), leaf('b')), 'zz')

    expect(result).toEqual({ containsSource: false, sideGroupId: null })
  })

  it('descends into a nested column to name its first pane', () => {
    const layout = split('horizontal', leaf('a'), split('vertical', leaf('b'), leaf('c')))

    expect(findSideGroupId(layout, 'a').sideGroupId).toBe('b')
  })
})

describe('resolveSideGroupPlacement', () => {
  it('returns the existing side pane so no second split is created', () => {
    expect(
      resolveSideGroupPlacement({
        layout: split('horizontal', leaf('a'), leaf('b')),
        activeGroupId: 'a'
      })
    ).toEqual({ sourceGroupId: 'a', groupId: 'b' })
  })

  it('leaves groupId null so the caller creates the split', () => {
    expect(resolveSideGroupPlacement({ layout: leaf('a'), activeGroupId: 'a' })).toEqual({
      sourceGroupId: 'a',
      groupId: null
    })
  })

  it('still resolves a source when no layout has been built yet', () => {
    expect(resolveSideGroupPlacement({ layout: null, firstGroupId: 'a' })).toEqual({
      sourceGroupId: 'a',
      groupId: null
    })
  })

  it('returns null when the worktree has no panes at all', () => {
    expect(resolveSideGroupPlacement({ layout: null })).toBeNull()
  })
})

describe('resolveGroupIdForTab', () => {
  const tabs = [
    { id: 't1', groupId: 'a' },
    { id: 't2', groupId: 'b' }
  ]

  it('finds the pane holding a tab', () => {
    expect(resolveGroupIdForTab(tabs, 't2')).toBe('b')
  })

  it('returns null for an unknown or absent tab id', () => {
    expect(resolveGroupIdForTab(tabs, 'nope')).toBeNull()
    expect(resolveGroupIdForTab(tabs, null)).toBeNull()
    expect(resolveGroupIdForTab(tabs, undefined)).toBeNull()
  })
})
