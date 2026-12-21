// Bot Export and Import through local files, the desktop's stand-in for sharing by link.
import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { join } from 'node:path'
import * as z from 'zod'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { BotShareReview } from '../../shared/bots/bot-share-received'
import {
  BOT_FILE_EXTENSION,
  exportBotShareFile,
  reviewBotShareFile
} from '../bots/sharing/bot-share-file'
import { showSingleFlightOpenDialog } from './dialogs/single-flight-open-dialog'

const ExportArgs = z.object({
  botId: z.string().min(1),
  candidateId: z.string().min(1),
  note: z.string()
})

const FILTERS = [{ name: 'Orca bot', extensions: [BOT_FILE_EXTENSION] }]

let registered = false

export function registerBotFileHandlers(runtime: OrcaRuntimeService): void {
  if (registered) {
    return
  }
  registered = true

  /** The saved file's path; null when the person cancels. */
  ipcMain.handle('botFile:export', async (event, raw: unknown): Promise<string | null> => {
    const { botId, candidateId, note } = ExportArgs.parse(raw)
    const bot = runtime.bots.list().find((entry) => entry.id === botId)
    if (!bot) {
      throw new Error('That bot is not on this computer.')
    }
    const parent = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.SaveDialogOptions = {
      defaultPath: join(app.getPath('downloads'), `${bot.folder}.${BOT_FILE_EXTENSION}`),
      filters: FILTERS
    }
    const picked = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options)
    if (picked.canceled || !picked.filePath) {
      return null
    }
    await exportBotShareFile(await runtime.botShares(), bot, candidateId, note, picked.filePath)
    return picked.filePath
  })

  /** The picked file's review, as a link's; null when the person cancels. */
  ipcMain.handle('botFile:import', async (event): Promise<BotShareReview | null> => {
    const picked = await showSingleFlightOpenDialog(
      { properties: ['openFile'], filters: FILTERS },
      BrowserWindow.fromWebContents(event.sender)
    )
    const filePath = picked.filePaths[0]
    if (picked.canceled || !filePath) {
      return null
    }
    return reviewBotShareFile(await runtime.botShares(), filePath)
  })
}
