// A GitHub rule's from= and except= people, looked up by login with this computer's gh, where no
// Orca Cloud does it. The rule keeps GitHub's numeric user ids, which the checker matches.
import type { CloudTriggers, TriggerPeopleSearch } from '../automations/bot-trigger-people'
import { ghRestGet } from './github-rest-get'

const LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/

export const localGitHubPeople: TriggerPeopleSearch = async (source, query) => {
  const login = query.trim().replace(/^@/, '')
  if (source !== 'github' || !LOGIN.test(login)) {
    return source === 'github' ? [] : null
  }
  try {
    const user = (await ghRestGet(`users/${login}`)) as { login?: unknown; id?: unknown }
    return typeof user.login === 'string' && typeof user.id === 'number'
      ? [{ id: String(user.id), name: user.login }]
      : []
  } catch (error) {
    return /HTTP 404/.test(String(error)) ? [] : null
  }
}

/** What the local GitHub checker takes beyond the base events: from=me and except=. */
export const LOCAL_TRIGGERS: CloudTriggers = {
  own: true,
  github2: false,
  workflows: false,
  ciFinished: false,
  except: true,
  project: false
}
