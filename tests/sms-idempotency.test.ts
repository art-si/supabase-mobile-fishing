import test from 'node:test'
import assert from 'node:assert/strict'
import { createSupabaseDeliveryStore } from '../supabase/functions/_shared/sms-idempotency'

test('SMS ledger requires a configured endpoint and service credential', () => {
  assert.throws(() => createSupabaseDeliveryStore({
    supabaseUrl: '', serviceRoleKey: '', fetch,
  }), /SMS_DELIVERY_STORE_UNAVAILABLE/)
})
