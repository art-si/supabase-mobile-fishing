// Allowlist only: no credentials, request bodies, OTPs or arbitrary SQL.
const PROJECT = 'jupuypvmgjpnpntfetqv'
const LIMIT = 1000
const MAX_ROWS = 20000
const MAX_CONTENT_BYTES = 16 * 1024 * 1024
const FIELDS = {
  edge_logs:
    "id,timestamp,log_attributes['request_id'] as request_id,log_attributes['request.method'] as method,log_attributes['request.path'] as path,log_attributes['request.host'] as host,log_attributes['request.headers.cf_connecting_ip'] as source_ip,log_attributes['request.headers.user_agent'] as user_agent,log_attributes['request.sb.auth_user'] as auth_user,log_attributes['response.status_code'] as status_code",
  auth_audit_logs:
    "id,timestamp,log_attributes['auth_audit_event.action'] as action,log_attributes['auth_audit_event.actor_id'] as actor_id,log_attributes['auth_audit_event.audit_log_id'] as audit_log_id,log_attributes['auth_audit_event.request_id'] as request_id,log_attributes['auth_audit_event.user_agent'] as user_agent"
}
const ALLOWED = {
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

export async function collectArchive({ fetchImpl, token, start, end, now = Date.now }) {
  if (!token || typeof fetchImpl !== 'function') throw new Error('Missing archive configuration')
  const from = new Date(start),
    to = new Date(end)
  if (
    !Number.isFinite(+from) ||
    !Number.isFinite(+to) ||
    +to <= +from ||
    +to - +from > 6 * 3600000 ||
    +from % 60000 ||
    +to % 60000
  )
    throw new Error('Invalid archive window')
  const rows = { edge_logs: [], auth_audit_logs: [] }
  const seen = new Set()
  let contentBytes = 0
  const deadline = now() + 60000
  let requests = 0
  async function fetchWindow(source, a, b) {
    const remaining = deadline - now()
    if (remaining <= 0 || ++requests > 24) throw new Error('Archive query budget exceeded')
    const left = a.toISOString(),
      right = b.toISOString()
    const sql = `select ${FIELDS[source]} from logs where source='${source}' and timestamp >= parseDateTime64BestEffort('${left}') and timestamp < parseDateTime64BestEffort('${right}') order by timestamp,id limit ${LIMIT}`
    const url = new URL(`https://api.supabase.com/v1/projects/${PROJECT}/analytics/endpoints/logs`)
    url.searchParams.set('sql', sql)
    url.searchParams.set('iso_timestamp_start', left)
    url.searchParams.set('iso_timestamp_end', right)
    const response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(Math.min(25000, remaining))
    })
    if (!response.ok) throw new Error('Archive query failed')
    const payload = await response.json()
    if (payload.error || !Array.isArray(payload.result) || payload.result.length > LIMIT)
      throw new Error('Archive query returned invalid data')
    if (payload.result.length === LIMIT) {
      if (+b - +a <= 60000) throw new Error('Archive window exceeds safe query limit')
      const mid = new Date(+a + Math.floor((+b - +a) / 120000) * 60000)
      await fetchWindow(source, a, mid)
      await fetchWindow(source, mid, b)
      return
    }
    for (const row of payload.result) {
      if (!row || typeof row.id !== 'string' || !row.id || seen.has(`${source}/${row.id}`))
        throw new Error('Missing or duplicate event identifier')
      if (Object.keys(row).some((key) => !ALLOWED[source].includes(key)))
        throw new Error('Unexpected archive field')
      seen.add(`${source}/${row.id}`)
      if (seen.size > MAX_ROWS) throw new Error('Archive exceeds safe size')
      contentBytes += new TextEncoder().encode(JSON.stringify(row)).length
      if (contentBytes > MAX_CONTENT_BYTES) throw new Error('Archive exceeds safe size')
      rows[source].push(row)
    }
  }
  for (const source of Object.keys(FIELDS)) await fetchWindow(source, from, to)
  const data = {
    version: 1,
    project: PROJECT,
    window_start: from.toISOString(),
    window_end: to.toISOString(),
    sources: rows,
    note: 'Partial capture; source port and delayed events are not guaranteed.'
  }
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  const fingerprint = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))
  return {
    gzip: new Uint8Array(await new Response(stream).arrayBuffer()),
    fingerprint,
    counts: Object.fromEntries(Object.entries(rows).map(([key, value]) => [key, value.length]))
  }
}
