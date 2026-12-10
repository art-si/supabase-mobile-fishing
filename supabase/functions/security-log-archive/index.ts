import { createArchiveHandler } from './handler.mjs'

const base = 'https://jupuypvmgjpnpntfetqv.supabase.co'
function config() {
  const archiveHex = Deno.env.get('FISHING_ARCHIVE_AES_KEY') || ''
  if (Deno.env.get('SUPABASE_URL') !== base || !/^[a-f0-9]{64}$/.test(archiveHex))
    throw new Error('Archive configuration unavailable')
  return {
    hmacKey: Deno.env.get('FISHING_ARCHIVE_HMAC_KEY') || '',
    logToken: Deno.env.get('FISHING_LOGS_READ_TOKEN') || '',
    serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
    archiveKey: Uint8Array.from(archiveHex.match(/../g)!, (pair) => Number.parseInt(pair, 16))
  }
}

async function rpc(name: string, body: Record<string, unknown> = {}) {
  const key = config().serviceKey
  const response = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  })
  if (!response.ok) throw new Error('Archive metadata request failed')
  return response.json()
}

Deno.serve(
  createArchiveHandler({
    fetchImpl: fetch,
    config,
    getUsage: () => rpc('fishing_archive_usage'),
    claim: (end: string) => rpc('fishing_archive_claim', { p_window_end: end }),
    finish: (result: {
      end: string
      lease: string
      succeeded: boolean
      objectName?: string
      bytes?: number
      counts?: { edge_logs: number; auth_audit_logs: number }
    }) =>
      rpc('fishing_archive_finish', {
        p_window_end: result.end,
        p_lease: result.lease,
        p_succeeded: result.succeeded,
        p_object_name: result.objectName ?? null,
        p_bytes: result.bytes ?? null,
        p_edge_count: result.counts?.edge_logs ?? null,
        p_audit_count: result.counts?.auth_audit_logs ?? null
      })
  })
)
