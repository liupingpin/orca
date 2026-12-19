import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { spawnProcess } from '@orca/process-host'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { loadClaudeAgentSdk } from '../claude/claude-agent-sdk-loader'
import { createClaudeCodeProcessSpawn } from '../claude/child-process/claude-agent-sdk-process-spawn'
import { resolveClaudeStructuredInvocation } from '../claude/structured/launch/claude-structured-launch-resolution'
import { claudeStructuredAuthPolicyForSettings } from '../claude-accounts/runtime-auth/claude-structured-auth-policy'
import { applyClaudeEnvPatch } from '../claude-accounts/runtime-auth/environment'
import { resolveStructuredAgentCommandAsync } from '../native-chat/agent-launch/structured-agent-command-resolution'
import type { CommitMessageAgentEnvironmentResolvers } from '../text-generation/execution/commit-message-agent-environment'
import type { CompletionLaunch } from './inline-completion-service'

/** The cheapest family the subscription offers; a completion is latency-bound, not quality-bound. */
export const INLINE_COMPLETION_MODEL = 'haiku'

export type InlineCompletionLaunchDeps = {
  getSettings: () => GlobalSettings
  /** The background-agent resolvers commit messages use: selected account and login-shell env. */
  agentEnv?: Pick<
    CommitMessageAgentEnvironmentResolvers,
    'prepareForClaudeLaunch' | 'resolveBaseEnvironment'
  >
}

/**
 * Resolves the user's own `claude` the way structured chats do: the configured command or the
 * one on the login shell's PATH (a GUI launch on macOS has no shell PATH of its own), with the
 * selected Claude account's environment applied. No API key and no proxy: the CLI's own login.
 */
export async function resolveInlineCompletionLaunch(
  deps: InlineCompletionLaunchDeps
): Promise<CompletionLaunch> {
  const settings = deps.getSettings()
  const { agentEnv } = deps
  const [{ query }, preparation] = await Promise.all([
    loadClaudeAgentSdk(),
    agentEnv?.prepareForClaudeLaunch?.({ runtime: 'host' })
  ])
  const envPatch = preparation?.envPatch ?? {}
  const { command, prefixArgs, env, account } = await resolveClaudeStructuredInvocation(
    {
      resolveCommand: (options) => resolveStructuredAgentCommandAsync('claude', settings, options),
      ...(agentEnv?.resolveBaseEnvironment
        ? { resolveInheritedEnv: agentEnv.resolveBaseEnvironment }
        : {}),
      resolveAuthPolicy: () => claudeStructuredAuthPolicyForSettings(settings)
    },
    (base) => applyClaudeEnvPatch(base, envPatch)
  )
  return {
    fingerprint: launchFingerprint(command, prefixArgs, account, env),
    workerOptions: () => {
      // One spawner per process: it records the child it started for teardown.
      const spawner = createClaudeCodeProcessSpawn(spawnProcess, process.platform, {
        pathToClaudeCodeExecutable: command,
        prefixArgs
      })
      return {
        // No tools and no settings sources, so the directory only has to exist.
        cwd: homedir(),
        model: INLINE_COMPLETION_MODEL,
        env,
        queryImpl: query,
        queryOverrides: {
          pathToClaudeCodeExecutable: command,
          spawnClaudeCodeProcess: spawner.spawn
        },
        onDispose: () => {
          void spawner.managed?.terminateTree().catch(() => {})
        }
      }
    }
  }
}

// Only what decides who answers: the shell env is reread and may churn unrelated variables.
function launchFingerprint(
  command: string,
  prefixArgs: readonly string[],
  account: string,
  env: Record<string, string>
): string {
  const identity = Object.entries(env)
    .filter(([key]) => /^(ANTHROPIC_|CLAUDE_)/.test(key))
    .sort(([a], [b]) => a.localeCompare(b))
  return createHash('sha256')
    .update(JSON.stringify({ command, prefixArgs, account, identity }))
    .digest('hex')
}
