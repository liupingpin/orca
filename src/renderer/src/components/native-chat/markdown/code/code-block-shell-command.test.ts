import { expect, it } from 'vitest'
import { codeBlockShellCommand } from './code-block-shell-command'

it('runs only shell-tagged blocks', () => {
  expect(codeBlockShellCommand('powershell', 'p4 opened')).toBe('p4 opened')
  expect(codeBlockShellCommand('Bash', 'ls -la\n')).toBe('ls -la')
  expect(codeBlockShellCommand('python', 'print(1)')).toBeNull()
  expect(codeBlockShellCommand(undefined, 'ls')).toBeNull()
  expect(codeBlockShellCommand('bash', '# only a comment\n\n')).toBeNull()
})

it('joins lines as separate commands, skipping comments', () => {
  expect(
    codeBlockShellCommand(
      'powershell',
      'p4 revert -c 197222 //streams/dev/...\r\n# then drop it\r\np4 shelve -d -c 197222\r\n\r\np4 change -d 197222'
    )
  ).toBe('p4 revert -c 197222 //streams/dev/...; p4 shelve -d -c 197222; p4 change -d 197222')
})

it('keeps continued lines as one command', () => {
  expect(codeBlockShellCommand('bash', 'docker run \\\n  --rm \\\n  alpine')).toBe(
    'docker run --rm alpine'
  )
  expect(codeBlockShellCommand('pwsh', 'Get-ChildItem `\n  -Recurse')).toBe(
    'Get-ChildItem -Recurse'
  )
  expect(codeBlockShellCommand('bash', 'cat a |\n  sort &&\n  echo done')).toBe(
    'cat a | sort && echo done'
  )
  expect(codeBlockShellCommand('bash', 'if true; then\n  echo hi\nfi')).toBe(
    'if true; then echo hi; fi'
  )
  expect(codeBlockShellCommand('pwsh', 'foreach ($x in 1..2) {\n  $x\n}')).toBe(
    'foreach ($x in 1..2) { $x; }'
  )
})

it('refuses blocks whose newlines are part of a literal', () => {
  expect(codeBlockShellCommand('bash', "cat <<'EOF'\nhi\nEOF")).toBeNull()
  expect(codeBlockShellCommand('powershell', "$s = @'\nhi\n'@")).toBeNull()
  expect(codeBlockShellCommand('bash', 'grep x <<< "$y"')).toBe('grep x <<< "$y"')
})
