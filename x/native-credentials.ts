import { createDeviceCredentials } from '@mobile-core/device-credentials'
import * as adapter from '@/uni_modules/mobile-pro-credentials'

const credentials = createDeviceCredentials(adapter, 'com.diaoyouji.fishing.auth.', 'dyj.auth.install.v1')
export const nativeCredentials = credentials.session
export const nativeLoginPassword = credentials.password

// This module is selected only for native x builds. A failed secure operation must
// reach the caller so it can keep the account signed out or show the existing error.
export function nativeCredentialsAvailable() { return true }
