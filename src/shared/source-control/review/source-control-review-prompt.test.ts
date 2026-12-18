import { describe, expect, it } from 'vitest'
import { buildReviewChangesPrompt } from './source-control-review-prompt'

describe('buildReviewChangesPrompt', () => {
  it('lists uncommitted and branch changes with how to read them', () => {
    const prompt = buildReviewChangesPrompt({
      worktreePath: '/repo',
      uncommittedEntries: [{ path: 'src/a.ts', status: 'modified', area: 'staged' }],
      branchEntries: [{ path: 'src/b.ts', status: 'added' }],
      compareBaseRef: 'origin/main',
      reviewIgnoreActive: true,
      reviewIgnoredCount: 4
    })
    expect(prompt).toContain('"src/a.ts" — staged, modified')
    expect(prompt).toContain('git diff --cached -- <path>')
    expect(prompt).toContain('Committed branch changes against origin/main (1):')
    expect(prompt).toContain('git diff origin/main...HEAD -- <path>')
    expect(prompt).toContain('.reviewignore')
    expect(prompt).toContain('(4 skipped)')
  })

  it('omits branch commands for an unsafe ref and the .reviewignore note when inactive', () => {
    const prompt = buildReviewChangesPrompt({
      worktreePath: null,
      uncommittedEntries: [],
      branchEntries: [{ path: 'src/b.ts', status: 'added' }],
      compareBaseRef: 'main; rm -rf /',
      reviewIgnoreActive: false,
      reviewIgnoredCount: 0
    })
    expect(prompt).not.toContain('rm -rf')
    expect(prompt).not.toContain('.reviewignore')
    expect(prompt).toContain('git status')
  })
})
