// Run through prepare-security-archive.ps1 -Verify. Never prints event data or keys.
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { createHmac } from 'node:crypto'
import { decryptArchive } from '../supabase/functions/security-log-archive/encryption.mjs'

const project = 'jupuypvmgjpnpntfetqv',
  base = `https://${project}.supabase.co`
const token = process.env.FISHING_OPERATIONS_TOKEN
const aes = process.env.FISHING_OPERATIONS_AES
const hmac = process.env.FISHING_OPERATIONS_HMAC
const requestedEnd = process.argv[2]
let stage = 'configuration',
  alreadyComplete
async function api(path, body) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${project}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(40000),
    redirect: 'error'
  })
  if (!response.ok) throw new Error('Management request failed')
  return response.json()
}
try {
  assert.ok(token && /^[a-f0-9]{64}$/.test(aes || '') && /^[a-f0-9]{64}$/.test(hmac || ''))
  if (requestedEnd) {
    stage = 'signed-invocation'
    const end = Date.parse(requestedEnd)
    assert.ok(Number.isFinite(end) && end % 3600000 === 2700000)
    const stamp = String(Math.floor(Date.now() / 1000)),
      window = String(end / 1000)
    const signature = createHmac('sha256', hmac)
      .update(`fishing-security-archive.v2.${stamp}.${window}`)
      .digest('hex')
    const response = await fetch(`${base}/functions/v1/security-log-archive`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-archive-time': stamp,
        'x-archive-window': window,
        'x-archive-signature': signature
      },
      body: '{}',
      signal: AbortSignal.timeout(150000),
      redirect: 'error'
    })
    const result = await response.json()
    alreadyComplete = result.alreadyComplete === true
    if (!response.ok || result.stored !== true) {
      console.log(
        JSON.stringify({
          verified: false,
          stage,
          http_status: response.status,
          archive_stage: ['claim', 'collect', 'capacity', 'store', 'finish'].includes(result.stage)
            ? result.stage
            : undefined
        })
      )
      process.exit(1)
    }
  }
  stage = 'metadata'
  // The optional date was parsed as a Date before interpolation; no user SQL is accepted.
  const filter = requestedEnd
    ? `and window_end='${new Date(requestedEnd).toISOString()}'::timestamptz`
    : ''
  const runs = await api('/database/query', {
    query: `select window_end,object_name,archive_bytes,edge_count,audit_count from fishing_private.security_archive_runs where state='succeeded' ${filter} order by window_end desc limit 1`
  })
  assert.ok(Array.isArray(runs) && runs.length === 1)
  const run = runs[0]
  assert.match(run.object_name, /^[0-9TZ.:-]+-[a-f0-9-]{36}[.]flog$/)
  stage = 'storage-keys'
  const keys = await api('/api-keys')
  const service = keys.find((row) => row.name === 'service_role')?.api_key
  const anon = keys.find((row) => row.name === 'anon')?.api_key
  assert.ok(service && anon)
  const path = `fishing-security-archive/${run.object_name}`
  stage = 'download'
  const response = await fetch(`${base}/storage/v1/object/authenticated/${path}`, {
    headers: { apikey: service, Authorization: `Bearer ${service}` },
    signal: AbortSignal.timeout(30000),
    redirect: 'error'
  })
  assert.equal(response.status, 200)
  const encrypted = new Uint8Array(await response.arrayBuffer())
  assert.equal(encrypted.length, Number(run.archive_bytes))
  stage = 'decrypt'
  const keyBytes = new Uint8Array(Buffer.from(aes, 'hex'))
  const gzip = await decryptArchive(encrypted, keyBytes)
  const data = JSON.parse(gunzipSync(gzip, { maxOutputLength: 20 * 1024 * 1024 }).toString('utf8'))
  assert.equal(data.project, project)
  assert.equal(data.version, 1)
  assert.equal(+new Date(data.window_end), +new Date(run.window_end))
  assert.equal(+new Date(data.window_end) - +new Date(data.window_start), 2 * 3600000)
  const allowed = {
    edge_logs: [
      'id',
      'timestamp',
      'request_id',
      'method',
      'path',
      'host',
      'source_ip',
      'user_agent',
      'auth_user',
      'status_code'
    ],
    auth_audit_logs: [
      'id',
      'timestamp',
      'action',
      'actor_id',
      'audit_log_id',
      'request_id',
      'user_agent'
    ]
  }
  for (const [source, fields] of Object.entries(allowed)) {
    const rows = data.sources[source]
    assert.ok(Array.isArray(rows))
    assert.equal(rows.length, new Set(rows.map((row) => row.id)).size)
    assert.ok(rows.every((row) => Object.keys(row).every((field) => fields.includes(field))))
  }
  assert.equal(data.sources.edge_logs.length, Number(run.edge_count))
  assert.equal(data.sources.auth_audit_logs.length, Number(run.audit_count))
  const tampered = encrypted.slice()
  tampered[tampered.length - 1] ^= 1
  await assert.rejects(() => decryptArchive(tampered, keyBytes))
  stage = 'anonymous-denial'
  const denied = await fetch(`${base}/storage/v1/object/authenticated/${path}`, {
    headers: { apikey: anon, Authorization: `Bearer ${anon}` },
    signal: AbortSignal.timeout(30000),
    redirect: 'error'
  })
  assert.ok([400, 403, 404].includes(denied.status))
  stage = 'independent-counts'
  const url = new URL(`https://api.supabase.com/v1/projects/${project}/analytics/endpoints/logs`)
  url.searchParams.set(
    'sql',
    `select source,count() as events from logs where source in ('edge_logs','auth_audit_logs') and timestamp>=parseDateTime64BestEffort('${data.window_start}') and timestamp<parseDateTime64BestEffort('${data.window_end}') group by source`
  )
  url.searchParams.set('iso_timestamp_start', data.window_start)
  url.searchParams.set('iso_timestamp_end', data.window_end)
  const counted = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(40000),
    redirect: 'error'
  })
  assert.equal(counted.status, 200)
  const counts = await counted.json()
  assert.ok(Array.isArray(counts.result) && !counts.error)
  for (const source of Object.keys(allowed))
    assert.equal(
      data.sources[source].length,
      Number(counts.result.find((row) => row.source === source)?.events || 0)
    )
  console.log(
    JSON.stringify({
      verified: true,
      window_start: data.window_start,
      window_end: data.window_end,
      edge_events: run.edge_count,
      audit_events: run.audit_count,
      encrypted_bytes: encrypted.length,
      local_key_recovery: true,
      independent_counts: true,
      tampering_rejected: true,
      anonymous_read_denied: true,
      already_complete: alreadyComplete
    })
  )
} catch {
  console.log(JSON.stringify({ verified: false, stage, diagnostics: 'withheld' }))
  process.exitCode = 1
}
