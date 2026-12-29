export const FRAME_HEADER_SIZE = 6;
export const MAX_FRAME_SIZE = 65535;

export class ProtocolError extends Error {
  readonly code: string;
  constructor(message: string, code = 'PROTOCOL_ERROR') {
    super(message);
    this.name = 'ProtocolError';
    this.code = code;
  }
}

export function isProtocolError(err: unknown): err is ProtocolError {
  return err instanceof ProtocolError;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export class PacketWriter {
  private buf: Uint8Array;
  private view: DataView;
  private pos = 0;

  constructor(initialCapacity = 128) {
    this.buf = new Uint8Array(Math.max(16, initialCapacity));
    this.view = new DataView(this.buf.buffer, this.buf.byteOffset, this.buf.byteLength);
  }

  private ensure(extra: number): void {
    const need = this.pos + extra;
    if (need <= this.buf.byteLength) return;
    if (need > MAX_FRAME_SIZE) {
      throw new ProtocolError(`Packet body exceeds max frame size (${need})`, 'FRAME_TOO_LARGE');
    }
    let nextCap = this.buf.byteLength * 2;
    while (nextCap < need) nextCap *= 2;
    nextCap = Math.min(nextCap, MAX_FRAME_SIZE);
    const next = new Uint8Array(nextCap);
    next.set(this.buf.subarray(0, this.pos));
    this.buf = next;
    this.view = new DataView(this.buf.buffer, this.buf.byteOffset, this.buf.byteLength);
  }

  u8(v: number): this {
    this.ensure(1);
    this.view.setUint8(this.pos, v & 0xff);
    this.pos += 1;
    return this;
  }

  i8(v: number): this {
    this.ensure(1);
    this.view.setInt8(this.pos, v);
    this.pos += 1;
    return this;
  }

  u16(v: number): this {
    this.ensure(2);
    this.view.setUint16(this.pos, v & 0xffff, false);
    this.pos += 2;
    return this;
  }

  i16(v: number): this {
    this.ensure(2);
    this.view.setInt16(this.pos, v, false);
    this.pos += 2;
    return this;
  }

  u32(v: number): this {
    this.ensure(4);
    this.view.setUint32(this.pos, v >>> 0, false);
    this.pos += 4;
    return this;
  }

  i32(v: number): this {
    this.ensure(4);
    this.view.setInt32(this.pos, v | 0, false);
    this.pos += 4;
    return this;
  }

  f64(v: number): this {
    this.ensure(8);
    this.view.setFloat64(this.pos, v, false);
    this.pos += 8;
    return this;
  }

  str(s: string): this {
    const encoded = textEncoder.encode(s);
    if (encoded.byteLength > 0xffff) {
      throw new ProtocolError('String exceeds uint16 length limit', 'STRING_TOO_LONG');
    }
    this.u16(encoded.byteLength);
    this.bytes(encoded);
    return this;
  }

  bytes(data: Uint8Array): this {
    this.ensure(data.byteLength);
    this.buf.set(data, this.pos);
    this.pos += data.byteLength;
    return this;
  }

  get length(): number {
    return this.pos;
  }

  toUint8Array(): Uint8Array {
    return this.buf.slice(0, this.pos);
  }
}

export class PacketReader {
  private readonly buf: Uint8Array;
  private readonly view: DataView;
  private pos = 0;

  constructor(data: Uint8Array) {
    this.buf = data;
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }

  remaining(): number {
    return this.buf.byteLength - this.pos;
  }

  private need(count: number): void {
    if (this.pos + count > this.buf.byteLength) {
      throw new ProtocolError(`Unexpected end of packet (need ${count}, have ${this.remaining()})`, 'TRUNCATED');
    }
  }

  u8(): number {
    this.need(1);
    const v = this.view.getUint8(this.pos);
    this.pos += 1;
    return v;
  }

  i8(): number {
    this.need(1);
    const v = this.view.getInt8(this.pos);
    this.pos += 1;
    return v;
  }

  u16(): number {
    this.need(2);
    const v = this.view.getUint16(this.pos, false);
    this.pos += 2;
    return v;
  }

  i16(): number {
    this.need(2);
    const v = this.view.getInt16(this.pos, false);
    this.pos += 2;
    return v;
  }

  u32(): number {
    this.need(4);
    const v = this.view.getUint32(this.pos, false);
    this.pos += 4;
    return v;
  }

  i32(): number {
    this.need(4);
    const v = this.view.getInt32(this.pos, false);
    this.pos += 4;
    return v;
  }

  f64(): number {
    this.need(8);
    const v = this.view.getFloat64(this.pos, false);
    this.pos += 8;
    return v;
  }

  str(maxBytes = 4096): string {
    const len = this.u16();
    if (len > maxBytes) {
      throw new ProtocolError(`String length ${len} exceeds max ${maxBytes}`, 'STRING_TOO_LONG');
    }
    this.need(len);
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    try {
      return textDecoder.decode(slice);
    } catch {
      throw new ProtocolError('Invalid UTF-8 string in packet', 'INVALID_UTF8');
    }
  }

  bytes(len: number): Uint8Array {
    if (len < 0) throw new ProtocolError('Negative bytes length', 'BAD_LENGTH');
    this.need(len);
    const out = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return out;
  }
}

export interface DecodedFrame {
  id: number;
  body: Uint8Array;
}

export function encodeFrame(id: number, bodyOrBuilder?: Uint8Array | ((w: PacketWriter) => void)): Uint8Array {
  let body: Uint8Array;
  if (typeof bodyOrBuilder === 'function') {
    const w = new PacketWriter();
    bodyOrBuilder(w);
    body = w.toUint8Array();
  } else {
    body = bodyOrBuilder ?? new Uint8Array(0);
  }
  const totalLen = FRAME_HEADER_SIZE + body.byteLength;
  if (totalLen > MAX_FRAME_SIZE) {
    throw new ProtocolError(`Frame length ${totalLen} exceeds ${MAX_FRAME_SIZE}`, 'FRAME_TOO_LARGE');
  }
  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint16(0, totalLen, false);
  view.setInt32(2, id | 0, false);
  if (body.byteLength > 0) {
    out.set(body, FRAME_HEADER_SIZE);
  }
  return out;
}

export function decodeFrames(raw: Uint8Array): DecodedFrame[] {
  const frames: DecodedFrame[] = [];
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let offset = 0;
  while (offset < raw.byteLength) {
    if (offset + FRAME_HEADER_SIZE > raw.byteLength) {
      throw new ProtocolError('Truncated frame header', 'TRUNCATED_HEADER');
    }
    const len = view.getUint16(offset, false);
    if (len < FRAME_HEADER_SIZE || len > MAX_FRAME_SIZE) {
      throw new ProtocolError(`Invalid frame length: ${len}`, 'BAD_FRAME_LENGTH');
    }
    if (offset + len > raw.byteLength) {
      throw new ProtocolError(`Truncated frame body (expected ${len}, remaining ${raw.byteLength - offset})`, 'TRUNCATED_BODY');
    }
    const id = view.getInt32(offset + 2, false);
    const body = raw.subarray(offset + FRAME_HEADER_SIZE, offset + len);
    frames.push({ id, body });
    offset += len;
  }
  return frames;
}

/**
 * Outgoing frame batcher with optional in-flight opcode deduplication.
 * Mirrors the batching & dedup strategy observed in play.kyucvlcm.click.
 */
export class FrameBatcher {
  private readonly chunks: Uint8Array[] = [];
  private totalBytes = 0;
  private readonly inFlightKeys = new Set<string>();

  enqueue(id: number, bodyOrBuilder?: Uint8Array | ((w: PacketWriter) => void), dedupKey?: string): boolean {
    if (dedupKey !== undefined) {
      if (this.inFlightKeys.has(dedupKey)) return false;
      this.inFlightKeys.add(dedupKey);
    }
    const frame = encodeFrame(id, bodyOrBuilder);
    this.chunks.push(frame);
    this.totalBytes += frame.byteLength;
    return true;
  }

  clearDedupKey(dedupKey: string): void {
    this.inFlightKeys.delete(dedupKey);
  }

  get pendingBytes(): number {
    return this.totalBytes;
  }

  get pendingCount(): number {
    return this.chunks.length;
  }

  flush(): Uint8Array | null {
    if (this.chunks.length === 0) return null;
    if (this.chunks.length === 1) {
      const only = this.chunks[0]!;
      this.chunks.length = 0;
      this.totalBytes = 0;
      this.inFlightKeys.clear();
      return only;
    }
    const out = new Uint8Array(this.totalBytes);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    this.chunks.length = 0;
    this.totalBytes = 0;
    this.inFlightKeys.clear();
    return out;
  }
}
