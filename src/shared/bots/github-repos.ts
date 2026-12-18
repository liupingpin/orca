// The repos a bot's local GitHub connector watches, as the owner types them on the desktop or the phone.
import { BOT_MAX_GITHUB_REPOS } from './bot-record-schemas'

const REPO = /^([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/

/** owner/name from each line or comma-separated part, also from a github.com link; what isn't one. */
export function parseGitHubRepos(text: string): { repos: string[]; invalid: string[] } {
  const repos: string[] = []
  const invalid: string[] = []
  for (const raw of text.split(/[\n,]/)) {
    const part = raw.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')
    if (!part) {
      continue
    }
    const match = REPO.exec(part)
    if (!match) {
      invalid.push(raw.trim())
      continue
    }
    const repo = `${match[1]}/${match[2]}`
    if (!repos.some((seen) => seen.toLowerCase() === repo.toLowerCase())) {
      repos.push(repo)
    }
  }
  return { repos: repos.slice(0, BOT_MAX_GITHUB_REPOS), invalid }
}
