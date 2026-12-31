import type { CredentialAdapter } from '@mobile-core/credential-store'

// The Vapor exporter replaces this module with x/native-credentials.ts on each native platform.
export const nativeCredentials: CredentialAdapter | undefined = undefined
export const nativeLoginPassword: CredentialAdapter | undefined = undefined
