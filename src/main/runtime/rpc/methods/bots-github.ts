import { SHARE_SCOPED } from '../../../../shared/bots/bot-share-rpc-methods'
import { botShareScopedView } from '../../../bots/team-share/bot-share-scoped-view'
import { viewedAnswer } from '../../../bots/team-share/bot-share-connector-views'
// `bots.github.*`: the host account's GitHub link and installs, as this host's own Orca account.
import {
  BotGitHubDefaultBot,
  BotGitHubUnlink,
  BotGitHubUsers
} from '../../../../shared/rpc-contract/bots-connector-setup-params'
import { readGhSignIn } from '../../../bots/bot-local-sign-ins'
import { ghRestGet } from '../../../github-triggers/github-rest-get'
import type { LocalSignIns } from '../../../../shared/bots/bot-connectors-view'
import { defineMethod } from '../core'
import { withHostCloudClient } from './bots-slack'

/** gh on this host, which a bot's GitHub connector watches its repos with; who it is signed in as. */
async function localGitHub(): Promise<{ gh: LocalSignIns['gh']; login: string | null }> {
  const gh = await readGhSignIn()
  if (gh !== 'signed-in') {
    return { gh, login: null }
  }
  const user = await ghRestGet('user').catch(() => null)
  const login = user && typeof user === 'object' && 'login' in user ? user.login : null
  return { gh, login: typeof login === 'string' ? login : null }
}

/** What a bot's local GitHub connector needs; the rest below is Orca Cloud's GitHub App. */
export const BOT_LOCAL_GITHUB_METHODS = [
  defineMethod({
    name: 'bots.gh.status',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: null,
    handler: async () => localGitHub()
  })
] as const

export const BOT_GITHUB_METHODS = [
  defineMethod({
    name: 'bots.github.state',
    permission: 'accounts-admin',
    share: SHARE_SCOPED,
    params: null,
    // What the owner sees is what the next hello says, so a finished install reaches GitHub at once.
    handler: async (_params, context) => {
      const [state, gh] = await Promise.all([
        withHostCloudClient(context, (client) => {
          const { runtime } = context
          const read = () => client.githubState()
          const installations = runtime.connectorGitHubInstallations
          return installations
            ? installations.track(runtime.getConnectorCloud()?.signedInAccount() ?? null, read)
            : read()
        }),
        readGhSignIn()
      ])
      const result = state.ok ? { ...state, value: { ...state.value, gh } } : state
      return viewedAnswer(result, botShareScopedView(context)?.['bots.github.state'])
    }
  }),
  defineMethod({
    name: 'bots.github.users',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: BotGitHubUsers,
    handler: async ({ query }, context) =>
      withHostCloudClient(context, (client) => client.githubUsers(query))
  }),
  defineMethod({
    name: 'bots.github.unlink',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: BotGitHubUnlink,
    handler: async ({ userId }, context) =>
      withHostCloudClient(context, (client) => client.unlinkGitHub(userId))
  }),
  defineMethod({
    name: 'bots.github.setDefaultBot',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: BotGitHubDefaultBot,
    handler: async ({ botId, userId }, context) =>
      withHostCloudClient(context, (client) => client.setGitHubDefaultBot(botId, userId))
  })
]
