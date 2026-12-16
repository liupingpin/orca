// What a template needs the owner to set up: chat is Feishu, and GitHub goes through this computer's gh.
export const USES_GH =
  'Uses the GitHub CLI (gh) on this computer. If it isn’t signed in yet, run gh auth login once.'

export const GITHUB_EVENTS =
  'Add GitHub in the bot’s Connectors and pick the repos to watch. Orca checks them with the GitHub CLI (gh) on this computer about once a minute while it runs; run gh auth login once if it isn’t signed in.'

export const IN_FEISHU =
  'Add the bot to your Feishu group. It sees only messages that mention it, and direct messages.'

export const IN_FEISHU_USES_GH =
  'Add the bot to your Feishu group: it sees only messages that mention it, and direct messages. It reaches GitHub through the GitHub CLI (gh) on this computer; run gh auth login once if it isn’t signed in.'
