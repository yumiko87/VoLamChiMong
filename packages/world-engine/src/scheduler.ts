export class FixedTickScheduler {
  private timer: NodeJS.Timeout | null = null;
  private draining = false;
  private lastTickAt = 0;
  private readonly lagsMs: number[] = [];

  constructor(
    private readonly intervalMs: number,
    private readonly onTick: (nowMs: number, dtMs: number) => void,
    private readonly maxSamples = 120,
  ) {}

  start(): void {
    if (this.timer || this.draining) return;
    this.lastTickAt = Date.now();
    this.timer = setInterval(() => {
      if (this.draining) return;
      const now = Date.now();
      const dt = now - this.lastTickAt;
      this.lastTickAt = now;
      const lag = Math.max(0, dt - this.intervalMs);
      this.lagsMs.push(lag);
      if (this.lagsMs.length > this.maxSamples) this.lagsMs.shift();
      this.onTick(now, dt);
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  drain(): void {
    this.draining = true;
    this.stop();
  }

  get eventLoopP95Ms(): number {
    if (this.lagsMs.length === 0) return 0;
    const sorted = [...this.lagsMs].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    return sorted[idx] ?? 0;
  }
}
