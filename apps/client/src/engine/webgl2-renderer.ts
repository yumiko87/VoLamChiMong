export type Sharpness = 'high' | 'medium' | 'low' | 'ultra-low';

export interface RenderSettings {
  fpsCap: 0 | 60 | 30;
  sharpness: Sharpness;
  zoom: number; // 0.75..1.35
  ultraLiteAfk: boolean;
  hideOtherPlayers: boolean;
  hideEffects: boolean;
}

export interface RenderEntity {
  id: number;
  kind: 'player' | 'monster' | 'npc' | 'drop';
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  sect: number;
  level: number;
  isBoss?: boolean;
  isSelf?: boolean;
  sitting?: boolean;
}

export interface RenderPortal {
  id: number;
  x: number;
  y: number;
  targetScene: number;
  label: string;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  bornAt: number;
  ttlMs: number;
}

export interface AttackFx {
  x: number;
  y: number;
  color: [number, number, number, number];
  bornAt: number;
  ttlMs: number;
}

export interface SceneViewState {
  sceneId: number;
  sceneName: string;
  width: number;
  height: number;
  safeZone: boolean;
  selfId: number;
  camX: number;
  camY: number;
  entities: RenderEntity[];
  portals: RenderPortal[];
  floatingTexts: FloatingText[];
  attackFx: AttackFx[];
  obstacles: Array<{ x: number; y: number; w: number; h: number }>;
}

const VERT_SRC = `#version 300 es
precision mediump float;
in vec2 a_pos;
in vec4 a_col;
uniform vec2 u_resolution;
out vec4 v_col;
void main() {
  vec2 zeroToOne = a_pos / u_resolution;
  vec2 clip = zeroToOne * 2.0 - 1.0;
  gl_Position = vec4(clip * vec2(1.0, -1.0), 0.0, 1.0);
  v_col = a_col;
}`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec4 v_col;
out vec4 outColor;
void main() {
  outColor = v_col;
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('Failed to create shader');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`Shader compile error: ${info}`);
  }
  return s;
}

const MAX_QUADS = 8192;
const FLOATS_PER_VERTEX = 6; // x, y, r, g, b, a
const FLOATS_PER_QUAD = FLOATS_PER_VERTEX * 6;

const SECT_COLORS: Record<number, [number, number, number, number]> = {
  1: [0.95, 0.72, 0.22, 1], // Thiếu Lâm (gold)
  2: [0.35, 0.78, 0.98, 1], // Toàn Chân (cyan)
  3: [0.85, 0.56, 0.98, 1], // Cổ Mộ (lavender)
  4: [0.98, 0.48, 0.65, 1], // Đào Hoa (peach)
};

export class WebGL2Renderer {
  private readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private fallback2d: CanvasRenderingContext2D | null = null;
  private program: WebGLProgram | null = null;
  private vbo: WebGLBuffer | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private resLoc: WebGLUniformLocation | null = null;
  private readonly batch = new Float32Array(MAX_QUADS * FLOATS_PER_QUAD);
  private quadCount = 0;

  private settings: RenderSettings = {
    fpsCap: 60,
    sharpness: 'high',
    zoom: 1.0,
    ultraLiteAfk: false,
    hideOtherPlayers: false,
    hideEffects: false,
  };

  private tileSize = 36;
  private lastFrameMs = 0;
  private fpsSamples = 0;
  private fpsWindowStart = performance.now();
  currentFps = 0;
  mode: 'webgl2' | 'canvas2d' = 'webgl2';
  onCanvasClick?: (tileX: number, tileY: number, hitEntityId: number | null) => void;
  private lastState: SceneViewState | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.initContext();
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.gl = null;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.initContext();
    });
    this.canvas.addEventListener('click', (ev) => {
      if (!this.lastState || !this.onCanvasClick) return;
      const rect = this.canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      const effTile = this.tileSize * this.settings.zoom;
      const worldX = this.lastState.camX + (sx - rect.width / 2) / effTile;
      const worldY = this.lastState.camY + (sy - rect.height / 2) / effTile;

      // Hit-test monster/npc first
      let hitId: number | null = null;
      let bestDist = 1.1;
      for (const e of this.lastState.entities) {
        if (e.kind === 'player' && e.isSelf) continue;
        const d = Math.hypot(e.x - worldX, e.y - worldY);
        if (d < bestDist) {
          bestDist = d;
          hitId = e.id;
        }
      }
      this.onCanvasClick(Math.round(worldX), Math.round(worldY), hitId);
    });
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private initContext(): void {
    try {
      const gl = this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: 'high-performance',
      });
      if (!gl) throw new Error('WebGL2 unavailable');
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      const prog = gl.createProgram()!;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) ?? 'Program link error');
      }
      const vao = gl.createVertexArray()!;
      const vbo = gl.createBuffer()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.batch.byteLength, gl.DYNAMIC_DRAW);
      const posLoc = gl.getAttribLocation(prog, 'a_pos');
      const colLoc = gl.getAttribLocation(prog, 'a_col');
      const stride = FLOATS_PER_VERTEX * 4;
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(colLoc);
      gl.vertexAttribPointer(colLoc, 4, gl.FLOAT, false, stride, 8);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.resLoc = gl.getUniformLocation(prog, 'u_resolution');
      this.gl = gl;
      this.program = prog;
      this.vao = vao;
      this.vbo = vbo;
      this.mode = 'webgl2';
    } catch {
      this.gl = null;
      this.fallback2d = this.canvas.getContext('2d');
      this.mode = 'canvas2d';
    }
  }

  getSettings(): RenderSettings {
    return { ...this.settings };
  }

  updateSettings(patch: Partial<RenderSettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.resize();
  }

  private getDpr(): number {
    const base = Math.min(window.devicePixelRatio || 1, 2);
    switch (this.settings.sharpness) {
      case 'high': return base;
      case 'medium': return Math.max(1, base * 0.85);
      case 'low': return 0.75;
      case 'ultra-low': return 0.6;
    }
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = this.getDpr();
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  private pushQuad(x: number, y: number, w: number, h: number, c: [number, number, number, number]): void {
    if (this.quadCount >= MAX_QUADS) return;
    let i = this.quadCount * FLOATS_PER_QUAD;
    const b = this.batch;
    const [r, g, bl, a] = c;
    const x2 = x + w;
    const y2 = y + h;
    // tri 1
    b[i++] = x;  b[i++] = y;  b[i++] = r; b[i++] = g; b[i++] = bl; b[i++] = a;
    b[i++] = x2; b[i++] = y;  b[i++] = r; b[i++] = g; b[i++] = bl; b[i++] = a;
    b[i++] = x;  b[i++] = y2; b[i++] = r; b[i++] = g; b[i++] = bl; b[i++] = a;
    // tri 2
    b[i++] = x2; b[i++] = y;  b[i++] = r; b[i++] = g; b[i++] = bl; b[i++] = a;
    b[i++] = x2; b[i++] = y2; b[i++] = r; b[i++] = g; b[i++] = bl; b[i++] = a;
    b[i++] = x;  b[i++] = y2; b[i++] = r; b[i++] = g; b[i++] = bl; b[i++] = a;
    this.quadCount += 1;
  }

  render(state: SceneViewState, nowMs: number): void {
    const minMs = this.settings.ultraLiteAfk
      ? 200 // 5 FPS ultra-lite AFK mode
      : this.settings.fpsCap > 0
        ? 1000 / this.settings.fpsCap
        : 0;
    if (minMs > 0 && nowMs - this.lastFrameMs < minMs) return;
    this.lastFrameMs = nowMs;
    this.lastState = state;

    this.fpsSamples += 1;
    if (nowMs - this.fpsWindowStart >= 1000) {
      this.currentFps = Math.round((this.fpsSamples * 1000) / (nowMs - this.fpsWindowStart));
      this.fpsSamples = 0;
      this.fpsWindowStart = nowMs;
    }

    const cssW = window.innerWidth;
    const cssH = window.innerHeight;
    const effTile = this.tileSize * this.settings.zoom;
    const ox = cssW / 2 - state.camX * effTile;
    const oy = cssH / 2 - state.camY * effTile;

    if (this.gl && this.program && this.vao && this.vbo) {
      const gl = this.gl;
      this.quadCount = 0;

      // Ground theme: Chung Nam Sơn (jade meadow) vs Tương Dương (warm stone city)
      const isCity = state.sceneId === 20002;
      const startX = Math.max(0, Math.floor(-ox / effTile) - 1);
      const endX = Math.min(state.width - 1, Math.ceil((cssW - ox) / effTile) + 1);
      const startY = Math.max(0, Math.floor(-oy / effTile) - 1);
      const endY = Math.min(state.height - 1, Math.ceil((cssH - oy) / effTile) + 1);

      for (let ty = startY; ty <= endY; ty++) {
        for (let tx = startX; tx <= endX; tx++) {
          const border = tx === 0 || ty === 0 || tx === state.width - 1 || ty === state.height - 1;
          const checker = (tx + ty) % 2 === 0;
          let col: [number, number, number, number];
          if (border) {
            col = [0.09, 0.13, 0.18, 1];
          } else if (isCity) {
            col = checker ? [0.29, 0.27, 0.25, 1] : [0.26, 0.24, 0.22, 1];
          } else {
            col = checker ? [0.11, 0.24, 0.19, 1] : [0.10, 0.22, 0.17, 1];
          }
          this.pushQuad(ox + tx * effTile, oy + ty * effTile, effTile - 1, effTile - 1, col);
        }
      }

      // Obstacles (procedural walls/buildings)
      for (const ob of state.obstacles) {
        this.pushQuad(
          ox + ob.x * effTile,
          oy + ob.y * effTile,
          ob.w * effTile,
          ob.h * effTile,
          isCity ? [0.42, 0.31, 0.22, 1] : [0.15, 0.18, 0.24, 1],
        );
      }

      // Portals
      const pulse = 0.55 + 0.3 * Math.sin(nowMs * 0.005);
      for (const p of state.portals) {
        this.pushQuad(
          ox + (p.x - 0.6) * effTile,
          oy + (p.y - 0.6) * effTile,
          effTile * 1.2,
          effTile * 1.2,
          [0.2, 0.8, 0.95, pulse],
        );
      }

      // Entities
      for (const e of state.entities) {
        if (this.settings.ultraLiteAfk && !e.isSelf && e.kind === 'player') continue;
        if (this.settings.hideOtherPlayers && !e.isSelf && e.kind === 'player') continue;

        const px = ox + e.x * effTile;
        const py = oy + e.y * effTile;
        const sz = e.isBoss ? effTile * 0.95 : effTile * 0.68;

        // Ground shadow
        this.pushQuad(px - sz * 0.45, py + sz * 0.18, sz * 0.9, sz * 0.26, [0, 0, 0, 0.35]);

        let col: [number, number, number, number];
        if (e.kind === 'player') {
          col = SECT_COLORS[e.sect] ?? [0.95, 0.78, 0.3, 1];
        } else if (e.kind === 'monster') {
          col = e.isBoss ? [0.95, 0.18, 0.24, 1] : [0.85, 0.35, 0.22, 1];
        } else if (e.kind === 'npc') {
          col = [0.35, 0.92, 0.56, 1];
        } else {
          col = [0.98, 0.88, 0.28, 1];
        }
        this.pushQuad(px - sz / 2, py - sz / 2, sz, sz, col);

        // Self highlight ring
        if (e.isSelf) {
          this.pushQuad(px - sz * 0.6, py - sz * 0.6, sz * 1.2, 2.5, [1, 0.92, 0.45, 0.95]);
          this.pushQuad(px - sz * 0.6, py + sz * 0.55, sz * 1.2, 2.5, [1, 0.92, 0.45, 0.95]);
        }

        // HP bar
        if ((e.kind === 'monster' || e.kind === 'player') && e.maxHp > 0) {
          const bw = effTile * 0.95;
          const bh = 4.5;
          const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
          this.pushQuad(px - bw / 2, py - sz * 0.78, bw, bh, [0.05, 0.05, 0.08, 0.8]);
          this.pushQuad(
            px - bw / 2,
            py - sz * 0.78,
            bw * ratio,
            bh,
            e.kind === 'monster' ? [0.95, 0.25, 0.22, 1] : [0.22, 0.88, 0.45, 1],
          );
        }
      }

      // Attack VFX quads
      if (!this.settings.ultraLiteAfk && !this.settings.hideEffects) {
        for (const fx of state.attackFx) {
          const age = (nowMs - fx.bornAt) / fx.ttlMs;
          if (age < 0 || age > 1) continue;
          const radius = effTile * (0.4 + age * 1.1);
          const alpha = (1 - age) * 0.75;
          this.pushQuad(
            ox + fx.x * effTile - radius / 2,
            oy + fx.y * effTile - radius / 2,
            radius,
            radius,
            [fx.color[0], fx.color[1], fx.color[2], alpha],
          );
        }
      }

      gl.clearColor(0.05, 0.08, 0.13, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.program);
      gl.uniform2f(this.resLoc, cssW, cssH);
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.batch.subarray(0, this.quadCount * FLOATS_PER_QUAD));
      gl.drawArrays(gl.TRIANGLES, 0, this.quadCount * 6);
    } else if (this.fallback2d) {
      const ctx = this.fallback2d;
      ctx.save();
      ctx.scale(this.getDpr(), this.getDpr());
      ctx.fillStyle = '#0d1420';
      ctx.fillRect(0, 0, cssW, cssH);
      for (const e of state.entities) {
        ctx.fillStyle = e.kind === 'monster' ? '#e11d48' : e.kind === 'npc' ? '#22c55e' : '#eab308';
        ctx.fillRect(ox + e.x * effTile - 12, oy + e.y * effTile - 12, 24, 24);
      }
      ctx.restore();
    }
  }
}
