import { createDeviceCredentials } from '@mobile-core/device-credentials'
import {
  prepareDeviceCredentials,
  readDeviceCredential,
  writeDeviceCredential,
  removeDeviceCredential
} from '@/uni_modules/mobile-pro-credentials'

// Resolve UTS methods directly. Native plugin methods need not be enumerable.
const adapter = { prepareDeviceCredentials, readDeviceCredential, writeDeviceCredential, removeDeviceCredential }
const credentials = createDeviceCredentials(adapter, 'com.diaoyouji.fishing.auth.', 'dyj.auth.install.v1')
export const nativeCredentials = credentials.session
export const nativeLoginPassword = credentials.password
