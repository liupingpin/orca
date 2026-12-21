import { describe, expect, it, vi } from 'vitest'
import { resolveUniqueBranchName, type GitExec } from './branch-rename'

function listingRefs(...refs: string[]): GitExec {
  return vi.fn(async (args: string[]) => {
    expect(args).toEqual(['for-each-ref', '--format=%(refname)', 'refs/heads/'])
    return { stdout: refs.map((ref) => `${ref}\n`).join('') }
  })
}

describe('resolveUniqueBranchName', () => {
  const compute = (leaf: string): string => `you/${leaf}`

  it.each([
    [[], 'you/fix-auth'],
    [['refs/heads/you/fix-auth'], 'you/fix-auth-2'],
    // Case and Unicode-NFD aliases share one ref file on case-folding filesystems.
    [['refs/heads/You/Fix-Auth'], 'you/fix-auth-2'],
    [['refs/heads/you/fix-auth/topic'], 'you/fix-auth-2'],
    [['refs/heads/you/FIX-AUTH/topic'], 'you/fix-auth-2'],
    [['refs/heads/you/fix-auth-old'], 'you/fix-auth'],
    // An existing `you` blocks every `you/...` candidate.
    [['refs/heads/you'], null]
  ])('picks a name free of local ref conflicts given %j', async (refs, expected) => {
    expect(
      await resolveUniqueBranchName([listingRefs(...refs)], 'fix-auth', compute, 'you/main', 3)
    ).toBe(expected)
  })

  it('accepts the current branch name but still honors its case-fold aliases', async () => {
    const exec = listingRefs('refs/heads/you/octopus')
    expect(await resolveUniqueBranchName([exec], 'octopus', compute, 'you/octopus')).toBe(
      'you/octopus'
    )
    const aliased = listingRefs('refs/heads/you/fix-auth/topic', 'refs/heads/YOU/FIX-AUTH/TOPIC')
    expect(
      await resolveUniqueBranchName([aliased], 'fix-auth', compute, 'you/fix-auth/topic')
    ).toBe('you/fix-auth-2')
  })

  it('fails closed when the execution host cannot list local refs', async () => {
    const exec: GitExec = vi.fn().mockRejectedValue(new Error('host disconnected'))
    await expect(resolveUniqueBranchName([exec], 'fix-auth', compute, 'you/main')).rejects.toThrow(
      'host disconnected'
    )
  })
})
