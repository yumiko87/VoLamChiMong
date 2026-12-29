import { FrameBatcher, decodeFrames, type PacketWriter } from '@vlcm/protocol';

export type PacketHandler = (id: number, body: Uint8Array) => void;

export class NetClient {
  private ws: WebSocket | null = null;
  private readonly batcher = new FrameBatcher();
  private flushScheduled = false;
  private readonly listeners = new Map<number, PacketHandler[]>();
  private kicked = false;
  pingMs = 0;
  onKick?: (reason: string) => void;
  onClose?: (code: number, reason: string) => void;

  connect(wsPath: string): Promise<void> {
    this.kicked = false;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = wsPath.startsWith('ws') ? wsPath : `${proto}//${location.host}${wsPath}`;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('Không thể kết nối WebSocket máy chủ.'));
      ws.onmessage = (ev) => {
        if (!(ev.data instanceof ArrayBuffer)) return;
        const frames = decodeFrames(new Uint8Array(ev.data));
        for (const f of frames) {
          const handlers = this.listeners.get(f.id);
          if (handlers) {
            for (const h of handlers) h(f.id, f.body);
          }
        }
      };
      ws.onclose = (ev) => {
        if (this.ws === ws) this.ws = null;
        if (!this.kicked) this.onClose?.(ev.code, ev.reason);
      };
    });
  }

  markKicked(reason: string): void {
    this.kicked = true;
    this.onKick?.(reason);
  }

  on(id: number, handler: PacketHandler): void {
    let list = this.listeners.get(id);
    if (!list) {
      list = [];
      this.listeners.set(id, list);
    }
    list.push(handler);
  }

  send(id: number, builder?: (w: PacketWriter) => void, dedupKey?: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const queued = this.batcher.enqueue(id, builder, dedupKey);
    if (!queued) return;
    if (!this.flushScheduled) {
      this.flushScheduled = true;
      queueMicrotask(() => {
        this.flushScheduled = false;
        const packed = this.batcher.flush();
        if (packed && this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(packed);
        }
      });
    }
  }

  close(): void {
    this.ws?.close(1000, 'client_close');
    this.ws = null;
  }
}
