import test from 'node:test';
import assert from 'node:assert/strict';
import {
  C2S,
  S2C,
  FrameBatcher,
  PacketReader,
  PacketWriter,
  ProtocolError,
  decodeFrames,
  encodeFrame,
  validateInboundPacket,
  MAX_FRAME_SIZE,
} from './index.js';

test('codec encodes and decodes big-endian fields and UTF-8 strings', () => {
  const frame = encodeFrame(S2C.Welcome, (w: PacketWriter) => {
    w.u8(7).i8(-5).u16(512).i16(-1234).u32(0xdeadbeef).i32(-42).f64(12345.678).str('Võ Lâm Chi Mộng');
  });
  const decoded = decodeFrames(frame);
  assert.equal(decoded.length, 1);
  assert.equal(decoded[0]!.id, S2C.Welcome);
  const r = new PacketReader(decoded[0]!.body);
  assert.equal(r.u8(), 7);
  assert.equal(r.i8(), -5);
  assert.equal(r.u16(), 512);
  assert.equal(r.i16(), -1234);
  assert.equal(r.u32(), 0xdeadbeef);
  assert.equal(r.i32(), -42);
  assert.ok(Math.abs(r.f64() - 12345.678) < 1e-9);
  assert.equal(r.str(), 'Võ Lâm Chi Mộng');
  assert.equal(r.remaining(), 0);
});

test('decodeFrames splits multiple frames packed in one WS message', () => {
  const batcher = new FrameBatcher();
  assert.equal(batcher.enqueue(C2S.AttrSheet), true);
  assert.equal(batcher.enqueue(C2S.AttrSheet, undefined, 'attr'), true);
  assert.equal(batcher.enqueue(C2S.AttrSheet, undefined, 'attr'), false); // deduped
  assert.equal(batcher.enqueue(C2S.Stop, (w: PacketWriter) => { w.i16(85).i16(92); }), true);
  const packed = batcher.flush();
  assert.ok(packed);
  const frames = decodeFrames(packed);
  assert.equal(frames.length, 3);
  assert.equal(frames[0]!.id, C2S.AttrSheet);
  assert.equal(frames[2]!.id, C2S.Stop);
  assert.equal(batcher.flush(), null);
});

test('codec rejects truncated and oversized frames', () => {
  assert.throws(() => decodeFrames(new Uint8Array([0, 4])), ProtocolError);
  assert.throws(() => decodeFrames(new Uint8Array([0, 5, 0, 0, 0, 1])), ProtocolError);
  assert.throws(() => decodeFrames(new Uint8Array([0, 20, 0, 0, 0, 1, 0, 0])), ProtocolError);
  assert.throws(() => encodeFrame(S2C.Notice, new Uint8Array(MAX_FRAME_SIZE)), ProtocolError);
});

test('validateInboundPacket enforces exact and range body bounds', () => {
  assert.doesNotThrow(() => validateInboundPacket(C2S.SceneReady, new Uint8Array(4)));
  assert.throws(() => validateInboundPacket(C2S.SceneReady, new Uint8Array(3)), ProtocolError);
  assert.doesNotThrow(() => validateInboundPacket(C2S.Attack, new Uint8Array(6)));
  assert.throws(() => validateInboundPacket(C2S.Attack, new Uint8Array(8)), ProtocolError);
  assert.doesNotThrow(() => validateInboundPacket(C2S.Walk, new Uint8Array(10)));
  assert.throws(() => validateInboundPacket(C2S.Walk, new Uint8Array(130)), ProtocolError);
});
