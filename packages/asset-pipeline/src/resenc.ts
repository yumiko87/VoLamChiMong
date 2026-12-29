import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

const MAGIC = 'VRE1';
const VERSION = 1;
const FLAG_GZIP = 1;
const HEADER_LEN = 4 + 1 + 1 + 2 + 12 + 16; // 36 bytes

export class AssetIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AssetIntegrityError';
  }
}

export function deriveContentAddressedPath(logicalPath: string, key: Buffer): string {
  const normalized = logicalPath.replaceAll('\\', '/').replace(/^\/+/, '');
  const digest = createHmac('sha256', key).update(normalized, 'utf8').digest('hex').slice(0, 32);
  return `rese/1/${digest.slice(0, 2)}/${digest}.vres`;
}

/**
 * Encodes payload into an authenticated VRE1 container:
 * [4B "VRE1" | 1B ver | 1B flags | 2B reserved | 12B IV | 16B GCM Tag | ciphertext]
 * Plaintext fallback is strictly disallowed on failure.
 */
export function encodeVre1(plaintext: Uint8Array, key: Uint8Array, compress = true): Buffer {
  if (key.byteLength !== 32) {
    throw new AssetIntegrityError('VRE1 key must be 32 bytes (AES-256-GCM)');
  }
  const body = compress ? gzipSync(plaintext) : Buffer.from(plaintext);
  const flags = compress ? FLAG_GZIP : 0;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const aad = Buffer.from(`${MAGIC}:${VERSION}:${flags}`, 'utf8');
  cipher.setAAD(aad);
  const ct = Buffer.concat([cipher.update(body), cipher.final()]);
  const tag = cipher.getAuthTag();

  const header = Buffer.alloc(HEADER_LEN);
  header.write(MAGIC, 0, 'ascii');
  header.writeUInt8(VERSION, 4);
  header.writeUInt8(flags, 5);
  header.writeUInt16BE(0, 6);
  iv.copy(header, 8);
  tag.copy(header, 20);
  return Buffer.concat([header, ct]);
}

export function decodeVre1(container: Uint8Array, key: Uint8Array): Buffer {
  if (key.byteLength !== 32) {
    throw new AssetIntegrityError('VRE1 key must be 32 bytes (AES-256-GCM)');
  }
  if (container.byteLength < HEADER_LEN) {
    throw new AssetIntegrityError('VRE1 container truncated');
  }
  const buf = Buffer.from(container.buffer, container.byteOffset, container.byteLength);
  const magic = buf.toString('ascii', 0, 4);
  if (magic !== MAGIC) {
    throw new AssetIntegrityError(`Invalid VRE1 magic: ${magic}`);
  }
  const version = buf.readUInt8(4);
  if (version !== VERSION) {
    throw new AssetIntegrityError(`Unsupported VRE1 version: ${version}`);
  }
  const flags = buf.readUInt8(5);
  const iv = buf.subarray(8, 20);
  const tag = buf.subarray(20, 36);
  const ct = buf.subarray(HEADER_LEN);

  let plain: Buffer;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(`${MAGIC}:${VERSION}:${flags}`, 'utf8'));
    decipher.setAuthTag(tag);
    plain = Buffer.concat([decipher.update(ct), decipher.final()]);
  } catch {
    throw new AssetIntegrityError('VRE1 authentication failed (wrong key or tampered data)');
  }

  if ((flags & FLAG_GZIP) !== 0) {
    try {
      return gunzipSync(plain);
    } catch {
      throw new AssetIntegrityError('VRE1 gzip decompression failed');
    }
  }
  return plain;
}
