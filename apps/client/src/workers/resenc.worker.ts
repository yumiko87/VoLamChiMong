/// <reference lib="webworker" />

/**
 * Off-main-thread VRE1 asset decryptor + native DecompressionStream worker.
 * Accepts AES-256-GCM 32-byte key derived from ECDH P-256 + HKDF-SHA256.
 * Plaintext fallback is strictly disabled.
 */
interface DecryptRequest {
  id: number;
  bytes: ArrayBuffer;
  rawKey: ArrayBuffer;
}

const MAGIC = 'VRE1';
const HEADER_LEN = 36;
const FLAG_GZIP = 1;

self.onmessage = async (event: MessageEvent<DecryptRequest>) => {
  const { id, bytes, rawKey } = event.data;
  try {
    if (bytes.byteLength < HEADER_LEN) {
      throw new Error('VRE1 truncated');
    }
    const u8 = new Uint8Array(bytes);
    const magic = String.fromCharCode(u8[0]!, u8[1]!, u8[2]!, u8[3]!);
    if (magic !== MAGIC) {
      throw new Error(`Invalid VRE1 magic: ${magic}`);
    }
    const version = u8[4]!;
    const flags = u8[5]!;
    const iv = u8.slice(8, 20);
    const tag = u8.slice(20, 36);
    const ct = u8.slice(HEADER_LEN);
    const combined = new Uint8Array(ct.byteLength + tag.byteLength);
    combined.set(ct, 0);
    combined.set(tag, ct.byteLength);

    const cryptoKey = await crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['decrypt']);
    const aad = new TextEncoder().encode(`${MAGIC}:${version}:${flags}`);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, cryptoKey, combined);

    let out: ArrayBuffer = plainBuf;
    if ((flags & FLAG_GZIP) !== 0 && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([plainBuf]).stream().pipeThrough(ds);
      out = await new Response(stream).arrayBuffer();
    }
    (self as unknown as Worker).postMessage({ id, ok: true, data: out }, [out]);
  } catch (err) {
    (self as unknown as Worker).postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
