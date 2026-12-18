import type { ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { SearchFileResult } from '../../shared/file-search/code-search-types'
import { runBundledRipgrepTextSearch } from './bundled-ripgrep-text-search'

let root: string
let spawned: ChildProcess[] = []
const fixtureBase = process.platform === 'darwin' ? realpathSync('/tmp') : tmpdir()

beforeEach(() => {
  root = mkdtempSync(join(fixtureBase, 'orca-search-progress-'))
  mkdirSync(join(root, 'src'))
  for (let index = 0; index < 12; index += 1) {
    writeFileSync(join(root, 'src', `file-${index}.ts`), `const needle${index} = 1\nneedle()\n`)
  }
  writeFileSync(join(root, 'other.ts'), 'no match here\n')
})

// A capped scan kills rg mid-walk; on Windows the dying process holds its cwd until it exits.
afterEach(async () => {
  const running = spawned.filter((child) => child.exitCode === null && child.signalCode === null)
  spawned = []
  await Promise.all(running.map((child) => once(child, 'close')))
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

function search(
  query: string,
  onProgress?: (files: SearchFileResult[]) => void,
  maxResults?: number
) {
  return runBundledRipgrepTextSearch({
    options: { query, rootPath: root, maxResults },
    rootPath: root,
    resultRootPath: root,
    onSpawn: (child) => {
      spawned.push(child)
      return () => undefined
    },
    ...(onProgress ? { onProgress } : {})
  })
}

it('streams every matched file exactly once before resolving with the full result', async () => {
  const streamed: SearchFileResult[] = []
  const result = await search('needle', (files) => streamed.push(...files))

  const streamedPaths = streamed.map((file) => file.relativePath)
  expect(new Set(streamedPaths).size).toBe(streamedPaths.length)
  expect([...streamedPaths].sort()).toEqual(result.files.map((file) => file.relativePath).sort())
  expect(streamed.every((file) => file.matchCount === 2)).toBe(true)
})

it('still streams the files collected before the result cap cut the scan off', async () => {
  const streamed: SearchFileResult[] = []
  const result = await search('needle', (files) => streamed.push(...files), 5)

  expect(result.truncated).toBe(true)
  expect(streamed.map((file) => file.relativePath).sort()).toEqual(
    result.files.map((file) => file.relativePath).sort()
  )
})

it('streams nothing for a search that fails', async () => {
  const streamed: SearchFileResult[] = []
  await expect(
    runBundledRipgrepTextSearch({
      options: { query: '(', rootPath: root, useRegex: true },
      rootPath: root,
      resultRootPath: root,
      onSpawn: () => () => undefined,
      onProgress: (files) => streamed.push(...files)
    })
  ).rejects.toThrow()
  expect(streamed).toEqual([])
})
