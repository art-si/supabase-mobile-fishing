import { createPageReturnState } from '@mobile-core/page-return-state'
// Login UI survives a Web Vapor page remount while visiting help or legal pages.
// Keep it in this JS context only; never persist passwords or create a session.
export interface LoginReturnState {
  phone: string
  code: string
  agreed: boolean
  remember: boolean
  passwordMode: boolean
  credentialsSelected: boolean
  sentTo: string
  until: number
  verifyUntil: number
}
const retention = createPageReturnState<LoginReturnState>()
export const rememberLoginReturn = retention.remember
export const takeLoginReturn = retention.take
export const clearLoginReturn = retention.clear
