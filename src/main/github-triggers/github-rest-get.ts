// A GET of GitHub's REST API through this computer's gh, as its signed-in user.
import { ghExecFileAsync } from '../git/command-runner/hosted-cli/gh-exec-file'
import { extractExecError } from '../git/command-runner/process-capture/exec-error'
import type { GhApi } from './github-repo-poll'

const GH_API_TIMEOUT_MS = 30_000

export const ghRestGet: GhApi = async (path, query = {}) => {
  const args = [
    'api',
    '-X',
    'GET',
    path,
    ...Object.entries(query).flatMap(([key, value]) => ['-f', `${key}=${value}`])
  ]
  try {
    const { stdout } = await ghExecFileAsync(args, { timeout: GH_API_TIMEOUT_MS })
    return JSON.parse(stdout) as unknown
  } catch (error) {
    // gh says the HTTP status on stderr ("HTTP 404"), which the poll reads.
    const stderr = extractExecError(error).stderr.trim()
    throw new Error(stderr || (error instanceof Error ? error.message : String(error)), {
      cause: error
    })
  }
}
