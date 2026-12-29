import zlib from 'node:zlib';
import { promisify } from 'node:util';
import type { IncomingMessage, ServerResponse } from 'node:http';

const gzipAsync = promisify(zlib.gzip);
const zstdCompressFn = (zlib as unknown as { zstdCompress?: (buf: Buffer, cb: (e: Error | null, res: Buffer) => void) => void }).zstdCompress;

export const hasNativeZstd = typeof zstdCompressFn === 'function';

async function compressZstd(buf: Buffer): Promise<Buffer> {
  if (!zstdCompressFn) throw new Error('zstd unavailable');
  return new Promise<Buffer>((resolve, reject) => {
    zstdCompressFn(buf, (err, res) => (err ? reject(err) : resolve(res)));
  });
}

export async function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  payload: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<void> {
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  const accept = String(req.headers['accept-encoding'] ?? '');

  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Vary', 'Accept-Encoding');
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }

  if (raw.byteLength >= 256) {
    if (hasNativeZstd && accept.includes('zstd')) {
      const compressed = await compressZstd(raw);
      res.setHeader('Content-Encoding', 'zstd');
      res.setHeader('Content-Length', String(compressed.byteLength));
      res.end(compressed);
      return;
    }
    if (accept.includes('gzip')) {
      const compressed = await gzipAsync(raw);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', String(compressed.byteLength));
      res.end(compressed);
      return;
    }
  }

  res.setHeader('Content-Length', String(raw.byteLength));
  res.end(raw);
}
