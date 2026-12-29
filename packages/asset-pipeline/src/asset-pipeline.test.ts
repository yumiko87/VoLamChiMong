import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { generateManifestKeyPair } from '@vlcm/security';
import {
  AssetIntegrityError,
  buildSignedManifest,
  decodeVre1,
  deriveContentAddressedPath,
  encodeVre1,
  sha256Hex,
  verifySignedManifest,
} from './index.js';

test('VRE1 container roundtrips with AES-256-GCM + gzip and rejects tampering', () => {
  const key = randomBytes(32);
  const wrongKey = randomBytes(32);
  const payload = Buffer.from(JSON.stringify({ scene: 20001, name: 'Chung Nam Sơn 2' }), 'utf8');
  const encoded = encodeVre1(payload, key, true);
  assert.deepEqual(decodeVre1(encoded, key), payload);
  assert.throws(() => decodeVre1(encoded, wrongKey), AssetIntegrityError);

  const tampered = Buffer.from(encoded);
  tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0xff;
  assert.throws(() => decodeVre1(tampered, key), AssetIntegrityError);
});

test('content-addressed path is deterministic and manifest signature validates', () => {
  const key = randomBytes(32);
  const p1 = deriveContentAddressedPath('data/scene/20001.json', key);
  const p2 = deriveContentAddressedPath('data\\scene\\20001.json', key);
  assert.equal(p1, p2);
  assert.match(p1, /^rese\/1\/[a-f0-9]{2}\/[a-f0-9]{32}\.vres$/);

  const kp = generateManifestKeyPair();
  const signed = buildSignedManifest(
    'v1',
    [{ logicalPath: 'data/scene/20001.json', vresPath: p1, sha256: sha256Hex(Buffer.from('abc')), bytes: 3 }],
    kp.privateKeyPem,
  );
  assert.equal(verifySignedManifest(signed, kp.publicKeyPem), true);
  signed.manifest.version = 'v2';
  assert.equal(verifySignedManifest(signed, kp.publicKeyPem), false);
});
