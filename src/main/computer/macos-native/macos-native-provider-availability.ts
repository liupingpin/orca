import { resolveMacOSComputerUseExecutablePath } from './macos-native-provider-paths'
import { supportsMacOSComputerUse } from './macos-native-provider-transport'

export function shouldUseMacOSNativeProvider(): boolean {
  return (
    process.platform === 'darwin' &&
    supportsMacOSComputerUse() &&
    resolveMacOSComputerUseExecutablePath() !== null
  )
}
