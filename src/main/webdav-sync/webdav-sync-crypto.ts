import { createCipheriv, createDecipheriv, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import * as z from 'zod'

const KEY_BYTES = 32
const IV_BYTES = 12
const TAG_BYTES = 16
const ENVELOPE_VERSION = 1
const SCRYPT = { N: 1 << 15, r: 8, p: 1 } as const

/** Public, kept at `<root>/info.json`: what every device needs to turn the sync password into the key. */
export const SyncKeyInfoSchema = z.object({
  format: z.literal('orca-webdav-sync'),
  version: z.literal(1),
  kdf: z.object({
    name: z.literal('scrypt'),
    salt: z.string(),
    N: z.number().int().positive(),
    r: z.number().int().positive(),
    p: z.number().int().positive()
  }),
  /** The master key sealed with the password-derived key. */
  wrappedKey: z.string(),
  createdAt: z.number()
})
export type SyncKeyInfo = z.infer<typeof SyncKeyInfoSchema>

export class SyncPasswordError extends Error {
  constructor() {
    super('The sync password does not match the one this WebDAV folder was set up with.')
    this.name = 'SyncPasswordError'
  }
}

function deriveKey(password: string, kdf: SyncKeyInfo['kdf']): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize('NFC'),
      Buffer.from(kdf.salt, 'base64'),
      KEY_BYTES,
      { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: 256 * kdf.N * kdf.r },
      (error, key) => (error ? reject(error) : resolve(key))
    )
  })
}

/** `version | iv | tag | ciphertext`; `aad` binds the bytes to where they are stored. */
export function sealBytes(key: Buffer, plaintext: Buffer, aad: string): Buffer {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(aad, 'utf8'))
  const body = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return Buffer.concat([Buffer.from([ENVELOPE_VERSION]), iv, cipher.getAuthTag(), body])
}

/** Throws when the bytes were changed, sealed under another key, or moved from another `aad`. */
export function openBytes(key: Buffer, sealed: Buffer, aad: string): Buffer {
  if (sealed.length < 1 + IV_BYTES + TAG_BYTES || sealed[0] !== ENVELOPE_VERSION) {
    throw new Error('Not an Orca sync envelope.')
  }
  const iv = sealed.subarray(1, 1 + IV_BYTES)
  const tag = sealed.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAAD(Buffer.from(aad, 'utf8'))
  decipher.setAuthTag(tag)
  return Buffer.concat([
    decipher.update(sealed.subarray(1 + IV_BYTES + TAG_BYTES)),
    decipher.final()
  ])
}

/** A new random master key, sealed under `password` for info.json. */
export async function createSyncKey(
  password: string,
  now = Date.now()
): Promise<{ key: Buffer; info: SyncKeyInfo }> {
  const kdf = { name: 'scrypt' as const, salt: randomBytes(16).toString('base64'), ...SCRYPT }
  const key = randomBytes(KEY_BYTES)
  const wrapping = await deriveKey(password, kdf)
  return {
    key,
    info: {
      format: 'orca-webdav-sync',
      version: 1,
      kdf,
      wrappedKey: sealBytes(wrapping, key, 'orca-sync-master-key').toString('base64'),
      createdAt: now
    }
  }
}

export async function unlockSyncKey(password: string, info: SyncKeyInfo): Promise<Buffer> {
  const wrapping = await deriveKey(password, info.kdf)
  try {
    const key = openBytes(wrapping, Buffer.from(info.wrappedKey, 'base64'), 'orca-sync-master-key')
    if (key.length !== KEY_BYTES) {
      throw new SyncPasswordError()
    }
    return key
  } catch {
    throw new SyncPasswordError()
  }
}

export function sameKey(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b)
}
