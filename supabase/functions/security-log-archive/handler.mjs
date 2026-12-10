// Scheduled backend only. HMAC proofs expire after 90 seconds; callers cannot
// read archives, submit arbitrary SQL or select a project/bucket.
import { collectArchive } from './collector.mjs'
import { decryptArchive, encryptArchive } from './encryption.mjs'
import { storeVerifiedArchive } from './storage.mjs'

const text = new TextEncoder()
const reply = (status, body) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const unhex = (value) => Uint8Array.from(value.match(/../g), (pair) => Number.parseInt(pair, 16))

export function createArchiveHandler({
  fetchImpl,
  config,
  getUsage,
  claim,
  finish,
  now = Date.now
}) {
  return async (request) => {
    if (request.method !== 'POST') return reply(405, { error: 'METHOD_NOT_ALLOWED' })
    let settings
    try {
      settings = config()
    } catch {
      return reply(503, { error: 'NOT_CONFIGURED' })
    }
    if (
      !settings ||
      !/^[a-f0-9]{64}$/.test(settings.hmacKey || '') ||
      !settings.logToken ||
      !settings.serviceKey ||
      !(settings.archiveKey instanceof Uint8Array) ||
      settings.archiveKey.length !== 32 ||
      typeof claim !== 'function' ||
      typeof finish !== 'function'
    )
      return reply(503, { error: 'NOT_CONFIGURED' })
    const timestamp = request.headers.get('x-archive-time') || ''
    const window = request.headers.get('x-archive-window') || ''
    const signature = request.headers.get('x-archive-signature') || ''
    const age = Math.floor(now() / 1000) - Number(timestamp)
    if (
      !/^[0-9]{10}$/.test(timestamp) ||
      !/^[0-9]{10}$/.test(window) ||
      !/^[a-f0-9]{64}$/.test(signature) ||
      !Number.isFinite(age) ||
      age < -5 ||
      age > 90
    )
      return reply(401, { error: 'UNAUTHORIZED' })
    const key = await crypto.subtle.importKey(
      'raw',
      text.encode(settings.hmacKey),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    )
    if (
      !(await crypto.subtle.verify(
        'HMAC',
        key,
        unhex(signature),
        text.encode(`fishing-security-archive.v2.${timestamp}.${window}`)
      ))
    )
      return reply(401, { error: 'UNAUTHORIZED' })
    const end = new Date(Number(window) * 1000)
    if (+end % 3600000 !== 2700000 || +end > now() - 5 * 60000 || +end < now() - 21 * 3600000)
      return reply(400, { error: 'INVALID_WINDOW' })
    let lease,
      capacityFailed = false,
      stage = 'claim'
    try {
      const state = await claim(end.toISOString())
      if (state?.state === 'complete') return reply(200, { stored: true, alreadyComplete: true })
      if (state?.state === 'busy') return reply(409, { error: 'ARCHIVE_BUSY' })
      if (state?.state !== 'claimed' || !/^[a-f0-9-]{36}$/.test(state.lease || ''))
        throw new Error('Archive lease unavailable')
      lease = state.lease
      const start = new Date(+end - 2 * 3600000)
      stage = 'collect'
      const archive = await collectArchive({
        fetchImpl,
        token: settings.logToken,
        start: start.toISOString(),
        end: end.toISOString()
      })
      const hex = archive.fingerprint.slice(0, 32)
      const objectId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
      const encrypted = await encryptArchive(archive.gzip, settings.archiveKey)
      stage = 'capacity'
      const usage = await getUsage()
      if (
        !usage ||
        !Number.isSafeInteger(usage.projectBytes) ||
        !Number.isSafeInteger(usage.archiveBytes) ||
        usage.projectBytes < 0 ||
        usage.archiveBytes < 0 ||
        usage.archiveBytes > usage.projectBytes
      )
        throw new Error('Invalid storage usage')
      // Conservative per-project limits only; organization-wide limits need a separate monitor.
      if (
        usage.projectBytes + encrypted.length > 500 * 1024 * 1024 ||
        usage.archiveBytes + encrypted.length > 256 * 1024 * 1024
      ) {
        capacityFailed = true
        throw new Error('Archive capacity exceeded')
      }
      const verifyExisting = async (existing) => {
        const gzip = await decryptArchive(existing, settings.archiveKey)
        const reader = new Blob([gzip])
          .stream()
          .pipeThrough(new DecompressionStream('gzip'))
          .getReader()
        const chunks = []
        let length = 0
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          length += value.length
          if (length > 20 * 1024 * 1024) {
            await reader.cancel()
            throw new Error('Archive exceeds verification limit')
          }
          chunks.push(value)
        }
        const raw = new Uint8Array(await new Blob(chunks).arrayBuffer())
        const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', raw))]
          .map((value) => value.toString(16).padStart(2, '0'))
          .join('')
        return hash === archive.fingerprint
      }
      stage = 'store'
      const stored = await storeVerifiedArchive({
        fetchImpl,
        serviceKey: settings.serviceKey,
        encrypted,
        start: start.toISOString(),
        objectId,
        verifyExisting
      })
      stage = 'finish'
      if (
        !(await finish({
          end: end.toISOString(),
          lease,
          succeeded: true,
          objectName: stored.objectName,
          bytes: stored.bytes,
          counts: archive.counts
        }))
      )
        throw new Error('Archive completion was not acknowledged')
      return reply(200, { stored: stored.verified, counts: archive.counts })
    } catch {
      if (lease) {
        try {
          await finish({ end: end.toISOString(), lease, succeeded: false })
        } catch {
          /* Lease expiry keeps an unacknowledged run retryable. */
        }
      }
      return reply(capacityFailed ? 507 : 502, {
        error: capacityFailed ? 'ARCHIVE_CAPACITY' : 'ARCHIVE_FAILED',
        stage
      })
    }
  }
}
