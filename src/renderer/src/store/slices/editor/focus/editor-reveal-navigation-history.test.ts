import { beforeEach, expect, it } from 'vitest'
import { editorNavigationHistory } from '@/lib/editor/navigation/navigation-history'
import { recordNavigationHistoryJump } from '@/lib/editor/navigation/navigation-history-jump'
import { createEditorTabsStore } from '../editor-slice-test-harness'

const origin = {
  worktreeId: 'wt-1',
  filePath: '/repo/src/a.ts',
  relativePath: 'src/a.ts',
  runtimeEnvironmentId: null,
  line: 10,
  column: 4,
  mode: 'edit' as const
}

async function openTarget(store: ReturnType<typeof createEditorTabsStore>): Promise<string> {
  // openFile may verify local file identity first, so it can resolve asynchronously.
  const fileId = await store.getState().openFile({
    filePath: '/repo/src/b.ts',
    relativePath: 'src/b.ts',
    worktreeId: 'wt-1',
    language: 'typescript',
    mode: 'edit'
  })
  if (!fileId) {
    throw new Error('openFile did not open the target')
  }
  return fileId
}

beforeEach(() => {
  editorNavigationHistory.clear()
})

it('records a reveal-driven jump so Back returns to the last visited location', async () => {
  const store = createEditorTabsStore()
  editorNavigationHistory.record(origin)
  const fileId = await openTarget(store)

  store.getState().setPendingEditorReveal({
    fileId,
    filePath: '/repo/src/b.ts',
    line: 40,
    column: 2,
    matchLength: 3,
    lfPosition: true
  })

  const back = editorNavigationHistory.back('wt-1')
  expect(back).toMatchObject({ filePath: '/repo/src/a.ts', line: 10, column: 4 })
  expect(editorNavigationHistory.forward('wt-1')).toMatchObject({
    filePath: '/repo/src/b.ts',
    line: 40,
    column: 2
  })
})

it('does not record a second entry when the caller already recorded the same jump', async () => {
  const store = createEditorTabsStore()
  const fileId = await openTarget(store)
  const destination = { ...origin, filePath: '/repo/src/b.ts', relativePath: 'src/b.ts', line: 40 }

  recordNavigationHistoryJump(origin, destination)
  store.getState().setPendingEditorReveal({
    fileId,
    filePath: '/repo/src/b.ts',
    line: 40,
    column: 4,
    matchLength: 0
  })

  expect(editorNavigationHistory.back('wt-1')).toMatchObject({ filePath: '/repo/src/a.ts' })
  expect(editorNavigationHistory.canGoBack('wt-1')).toBe(false)
})
