import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  diffieHellman,
  sign,
  verify,
  randomBytes,
} from 'node:crypto';

export interface EcdhKeyPair {
  privateKeyPem: string;
  publicKeySpkiB64: string;
}

export function createEcdhKeyPair(): EcdhKeyPair {
  const { privateKey, publicKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    privateKeyPem: privateKey,
    publicKeySpkiB64: publicKey.toString('base64'),
  };
}

export function deriveSessionAssetKey(
  privateKeyPem: string,
  peerPublicKeySpkiB64: string,
  salt: Uint8Array = randomBytes(16),
  info = 'vlcm-v2-session-asset-key',
): { key: Buffer; saltB64: string } {
  const priv = createPrivateKey(privateKeyPem);
  const pubDer = Buffer.from(peerPublicKeySpkiB64, 'base64');
  const pub = createPublicKey({ key: pubDer, format: 'der', type: 'spki' });
  const shared = diffieHellman({ privateKey: priv, publicKey: pub });
  const derived = Buffer.from(hkdfSync('sha256', shared, salt, Buffer.from(info, 'utf8'), 32));
  return { key: derived, saltB64: Buffer.from(salt).toString('base64') };
}

export interface Ed25519KeyPair {
  privateKeyPem: string;
  publicKeyPem: string;
}

export function generateManifestKeyPair(): Ed25519KeyPair {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { privateKeyPem: privateKey, publicKeyPem: publicKey };
}

export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalizeJson(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(',')}}`;
}

export function signManifest(payload: unknown, privateKeyPem: string): string {
  const data = Buffer.from(canonicalizeJson(payload), 'utf8');
  return sign(null, data, privateKeyPem).toString('base64');
}

export function verifyManifest(payload: unknown, signatureB64: string, publicKeyPem: string): boolean {
  try {
    const data = Buffer.from(canonicalizeJson(payload), 'utf8');
    const sig = Buffer.from(signatureB64, 'base64');
    return verify(null, data, publicKeyPem, sig);
  } catch {
    return false;
  }
}
