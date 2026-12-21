import { ipcRenderer } from 'electron'
import type { BotShareReview } from '../../../shared/bots/bot-share-received'

/** Bot Export and Import through local files (desktop only). */
export type BotFileApi = {
  /** The saved file's path; null when canceled. */
  export: (args: { botId: string; candidateId: string; note: string }) => Promise<string | null>
  /** The picked file's review; null when canceled. */
  import: () => Promise<BotShareReview | null>
}

export const botFileApi: BotFileApi = {
  export: (args) => ipcRenderer.invoke('botFile:export', args),
  import: () => ipcRenderer.invoke('botFile:import')
}
