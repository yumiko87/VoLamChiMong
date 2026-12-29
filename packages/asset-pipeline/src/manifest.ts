import { createHash } from 'node:crypto';
import { signManifest, verifyManifest } from '@vlcm/security';

export interface ManifestEntry {
  logicalPath: string;
  vresPath: string;
  sha256: string;
  bytes: number;
}

export interface AssetManifest {
  version: string;
  createdAt: string;
  entries: ManifestEntry[];
}

export interface SignedAssetManifest {
  manifest: AssetManifest;
  signature: string;
}

export function sha256Hex(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export function buildSignedManifest(
  version: string,
  entries: ManifestEntry[],
  privateKeyPem: string,
): SignedAssetManifest {
  const sorted = [...entries].sort((a, b) => a.logicalPath.localeCompare(b.logicalPath));
  const manifest: AssetManifest = {
    version,
    createdAt: new Date().toISOString(),
    entries: sorted,
  };
  const signature = signManifest(manifest, privateKeyPem);
  return { manifest, signature };
}

export function verifySignedManifest(signed: SignedAssetManifest, publicKeyPem: string): boolean {
  return verifyManifest(signed.manifest, signed.signature, publicKeyPem);
}
