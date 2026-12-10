// Immutable encrypted objects; the private bucket is rechecked before every write.
const BASE = 'https://jupuypvmgjpnpntfetqv.supabase.co/storage/v1/object'
const BUCKET_URL = 'https://jupuypvmgjpnpntfetqv.supabase.co/storage/v1/bucket'
const BUCKET = 'fishing-security-archive'

export async function storeVerifiedArchive({
  fetchImpl,
  serviceKey,
  encrypted,
  start,
  objectId = crypto.randomUUID(),
  verifyExisting
}) {
  const when = new Date(start)
  if (
    !Number.isFinite(+when) ||
    +when % 60000 ||
    typeof fetchImpl !== 'function' ||
    !serviceKey ||
    !(encrypted instanceof Uint8Array) ||
    encrypted.length < 33 ||
    encrypted.length > 20 * 1024 * 1024 ||
    !/^[a-f0-9-]{36}$/.test(objectId)
  )
    throw new Error('Invalid storage configuration')
  const filename = `${when.toISOString().replaceAll(':', '-')}-${objectId}.flog`
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Cache-Control': 'no-store'
  }
  const bucketResponse = await fetchImpl(`${BUCKET_URL}/${BUCKET}`, {
    headers,
    signal: AbortSignal.timeout(25000)
  })
  if (!bucketResponse.ok) throw new Error('Archive bucket check failed')
  const bucket = await bucketResponse.json()
  if (
    bucket.id !== BUCKET ||
    bucket.public !== false ||
    !Number.isFinite(Number(bucket.file_size_limit)) ||
    Number(bucket.file_size_limit) < encrypted.length ||
    !Array.isArray(bucket.allowed_mime_types) ||
    !bucket.allowed_mime_types.includes('application/octet-stream')
  )
    throw new Error('Archive bucket is not safely configured')
  const upload = await fetchImpl(`${BASE}/${BUCKET}/${filename}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' },
    body: encrypted,
    signal: AbortSignal.timeout(25000)
  })
  let exists = upload.status === 409
  if (upload.status === 400) {
    try {
      exists = String((await upload.json()).statusCode) === '409'
    } catch {
      exists = false
    }
  }
  if (!upload.ok && (!exists || typeof verifyExisting !== 'function'))
    throw new Error('Archive upload failed')
  const download = await fetchImpl(`${BASE}/authenticated/${BUCKET}/${filename}`, {
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(25000)
  })
  if (!download.ok) throw new Error('Archive readback failed')
  const restored = new Uint8Array(await download.arrayBuffer())
  if (exists) {
    if (!(await verifyExisting(restored))) throw new Error('Existing archive did not verify')
    return {
      stored: true,
      verified: true,
      alreadyPresent: true,
      bytes: restored.length,
      objectName: filename
    }
  }
  if (restored.length !== encrypted.length) throw new Error('Archive readback mismatch')
  const [expected, actual] = await Promise.all([
    crypto.subtle.digest('SHA-256', encrypted),
    crypto.subtle.digest('SHA-256', restored)
  ])
  if (!new Uint8Array(expected).every((byte, i) => byte === new Uint8Array(actual)[i]))
    throw new Error('Archive readback mismatch')
  return { stored: true, verified: true, bytes: encrypted.length, objectName: filename }
}
