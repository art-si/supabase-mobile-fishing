import assert from 'node:assert/strict'
import { gzipSync, gunzipSync } from 'node:zlib'
import { decryptArchive, encryptArchive } from '../supabase/functions/security-log-archive/encryption.mjs'

const source = new Uint8Array()
const key = crypto.getRandomValues(new Uint8Array(32))
const encrypted = await encryptArchive(gzipSync(source), key)
const restored = await decryptArchive(encrypted, key)
assert.deepEqual(new Uint8Array(gunzipSync(restored)), source)
console.log('已核对归档文件的压缩、加密、解密和解压往返。')
