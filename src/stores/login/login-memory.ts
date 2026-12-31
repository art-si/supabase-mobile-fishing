import {
  createRememberedLogin,
  type LoginSecret,
  type PasswordStore
} from '@mobile-core/remembered-login'
import {
  createBrowserPasswordStore,
  type BrowserPasswordEnvironment
} from '@mobile-core/browser-passwords'
import { nativeLoginPassword } from '../../utils/auth/native-credentials'
import { normalizeLoginIdentifier } from '@/utils/account/account-security'
import { sessionNotice } from '../../api/account/session'

const key = 'dyj.login.preference.v1'
const methodKey = 'dyj.login.password-first.v1'
let environment: BrowserPasswordEnvironment | undefined
// #ifdef H5
environment = {
  secure: window.isSecureContext,
  PasswordCredential: (window as unknown as BrowserPasswordEnvironment).PasswordCredential,
  credentials: navigator.credentials as unknown as BrowserPasswordEnvironment['credentials']
}
// #endif
const browserPasswords = createBrowserPasswordStore(environment)
const passwords: PasswordStore = {
  available: () => Boolean(nativeLoginPassword) || browserPasswords.available(),
  async read() {
    if (!nativeLoginPassword) return browserPasswords.read()
    const value = await nativeLoginPassword.read()
    if (!value || value.length > 4096) return null
    return JSON.parse(value)
  },
  async write(value) {
    if (!nativeLoginPassword) return browserPasswords.write(value)
    await nativeLoginPassword.write(JSON.stringify(value))
    return true
  },
  async remove() {
    if (nativeLoginPassword) await nativeLoginPassword.remove()
    else await browserPasswords.remove()
  }
}
export const rememberedLogin = createRememberedLogin({
  preferences: {
    read: () => uni.getStorageSync(key),
    write: (value) => uni.setStorageSync(key, value),
    remove: () => uni.removeStorageSync(key)
  },
  passwords,
  normalizeIdentifier: normalizeLoginIdentifier
})
export const rememberLoginLabel = () =>
  rememberedLogin.canSavePassword() ? '记住密码' : '记住账号'
// This records the login method only. Opting out still removes the saved identity and secret.
export function prefersPasswordLogin() {
  try {
    return uni.getStorageSync(methodKey) === true
  } catch {
    return false
  }
}
export function preferPasswordLogin() {
  try {
    uni.setStorageSync(methodKey, true)
  } catch {
    // A missing method preference should not interrupt login or credential removal.
  }
}
export async function saveLoginMemory(
  login: LoginSecret & { owner: string },
  remember: boolean,
  isCurrent: () => boolean
) {
  if (!isCurrent()) return
  preferPasswordLogin()
  try {
    if (remember) await rememberedLogin.save(login, isCurrent)
    else await rememberedLogin.forget()
  } catch {
    // Remembering an account is optional. Only failed removal needs action.
    if (!remember && isCurrent() && !sessionNotice.value)
      sessionNotice.value = '设备未能清除之前保存的登录信息，请检查本机存储。'
  }
}
export function displayLoginIdentifier(value: string) {
  return value.startsWith('+86') ? value.slice(3) : value
}
