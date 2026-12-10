// FLOG1: authenticated header, independent 96-bit nonce and AES-256-GCM ciphertext.
const MAGIC = new TextEncoder().encode('FLOG1')

async function keyFor(bytes, usage) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) throw new Error('Invalid archive key')
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, [usage])
}

export async function encryptArchive(gzip, keyBytes) {
  if (!(gzip instanceof Uint8Array) || !gzip.length) throw new Error('Invalid archive data')
  const key = await keyFor(keyBytes, 'encrypt')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: MAGIC }, key, gzip)
  )
  const result = new Uint8Array(MAGIC.length + iv.length + ciphertext.length)
  result.set(MAGIC)
  result.set(iv, MAGIC.length)
  result.set(ciphertext, MAGIC.length + iv.length)
  return result
}

export async function decryptArchive(blob, keyBytes) {
  if (
    !(blob instanceof Uint8Array) ||
    blob.length < MAGIC.length + 12 + 16 ||
    !MAGIC.every((value, i) => blob[i] === value)
  )
    throw new Error('Invalid archive format')
  const key = await keyFor(keyBytes, 'decrypt')
  const iv = blob.slice(MAGIC.length, MAGIC.length + 12)
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: MAGIC },
      key,
      blob.slice(MAGIC.length + 12)
    )
  )
}
