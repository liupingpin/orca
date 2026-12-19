import { describe, expect, it } from 'vitest'
import { rebaseWorkspaceExcludedPaths } from './workspace-exclude-root'

describe('rebaseWorkspaceExcludedPaths', () => {
  // A Task Folder tree lists the task root; Quick Open lists the member checkout under it.
  it('re-roots entries under the member and keeps any-depth patterns', () => {
    expect(
      rebaseWorkspaceExcludedPaths(
        ['api/vendor', 'web/dist', '*.meta', '**/tmp', 'api/*.log', 'api/gen/*.ts', 'api'],
        '/task',
        '/task/api'
      )
    ).toEqual(['vendor', '*.meta', '**/tmp', '/*.log', 'gen/*.ts'])
    expect(rebaseWorkspaceExcludedPaths(['api/vendor'], 'C:\\task', 'C:\\task\\api')).toEqual([
      'vendor'
    ])
  })

  it('keeps only any-depth patterns for a listing outside the tree root', () => {
    expect(rebaseWorkspaceExcludedPaths(['vendor', '*.meta'], '/task', '/elsewhere')).toEqual([
      '*.meta'
    ])
    expect(rebaseWorkspaceExcludedPaths(['vendor'], '/repo', '/repo')).toEqual(['vendor'])
  })
})
