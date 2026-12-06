import { createPageReturnState } from '@mobile-core/page-return-state'
export interface AccountVerificationState {
  phone: string
  code: string
  sentTo: string
  until: number
  verifyUntil: number
}
const retention = createPageReturnState<AccountVerificationState>()
export const rememberVerificationReturn = retention.remember
export const takeVerificationReturn = retention.take
export const clearVerificationReturn = retention.clear
