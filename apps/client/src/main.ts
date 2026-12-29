import {
  C2S,
  PacketReader,
  PLAYABLE_SECTS,
  S2C,
  SECT_NAMES,
} from '@vlcm/protocol';
import { WebGL2Renderer, type RenderEntity, type SceneViewState } from './engine/webgl2-renderer.js';
import { PortalClient, type ChannelDto, type RoleSummaryDto } from './net/portal-client.js';
import { NetClient } from './net/net-client.js';
import './ui/styles.css';

interface BagSlot {
  slot: number;
  itemId: number;
  count: number;
  bound: boolean;
}

interface ItemMeta {
  id: number;
  name: string;
  kind: string;
  value: number;
  price: number;
}

export class GameApp {
  private readonly uiRoot = document.getElementById('ui')!;
  private readonly canvas = document.getElementById('game') as HTMLCanvasElement;
  private readonly portal = new PortalClient();
  private readonly net = new NetClient();
  private readonly renderer = new WebGL2Renderer(this.canvas);

  private resencWorker: Worker | null = null;
  private tseWorker: Worker | null = null;

  private activePanel: 'none' | 'char' | 'bag' | 'map' | 'settings' | 'death' = 'none';
  private panelEl: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;
  private toastTimer = 0;

  private selfId = 0;
  private roleName = '';
  private sect = 1;
  private level = 1;
  private exp = 0;
  private expMax = 100;
  private hp = 100;
  private maxHp = 100;
  private mp = 100;
  private maxMp = 100;
  private pp = 100;
  private maxPp = 100;
  private chanKhi = 0;
  private freePoints = 0;
  private atk = 0;
  private def = 0;
  private copper = 0;
  private gold = 0;
  private boundGold = 0;
  private bagCapacity = 30;
  private bagItems: BagSlot[] = [];
  private itemDefs = new Map<number, ItemMeta>();
  private autoEnabled = false;
  private sitting = false;
  private primarySkillId = 1001;
  private pveCombo = 0;
  private channelId = 1;
  private lastDeathText = '';
  private chatLines: string[] = [];

  private sceneState: SceneViewState = {
    sceneId: 20001,
    sceneName: 'Chung Nam Sơn 2',
    width: 64,
    height: 64,
    safeZone: true,
    selfId: 0,
    camX: 32,
    camY: 32,
    entities: [],
    portals: [],
    floatingTexts: [],
    attackFx: [],
    obstacles: [
      { x: 14, y: 12, w: 6, h: 4 },
      { x: 42, y: 18, w: 5, h: 7 },
      { x: 18, y: 40, w: 8, h: 3 },
      { x: 44, y: 42, w: 6, h: 5 },
    ],
  };

  private hudRefs: {
    hp?: HTMLElement;
    mp?: HTMLElement;
    pp?: HTMLElement;
    stats?: HTMLElement;
    meta?: HTMLElement;
    chat?: HTMLElement;
    autoBtn?: HTMLButtonElement;
  } = {};

  private inGame = false;
  private rafId = 0;

  start(): void {
    this.initWorkers();
    this.bindNetworkHandlers();
    this.bindHotkeys();
    this.showLoginView();
    const loop = (now: number) => {
      if (this.inGame) {
        this.renderer.render(this.sceneState, now);
        if (this.hudRefs.meta) {
          const selfEnt = this.sceneState.entities.find((e) => e.isSelf);
          this.hudRefs.meta.textContent = `${this.sceneState.sceneName} (${selfEnt?.x ?? 0}, ${selfEnt?.y ?? 0}) · Kênh ${this.channelId} · FPS ${this.renderer.currentFps} · ${this.renderer.mode.toUpperCase()} · DOM ${document.querySelectorAll('*').length}`;
        }
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private initWorkers(): void {
    try {
      this.resencWorker = new Worker(new URL('./workers/resenc.worker.ts', import.meta.url), { type: 'module' });
      this.tseWorker = new Worker(new URL('./workers/tse.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      // Workers optional in restricted environments
    }
  }

  private showToast(text: string): void {
    if (!this.toastEl) {
      this.toastEl = document.createElement('div');
      this.toastEl.className = 'notice-toast';
      this.uiRoot.appendChild(this.toastEl);
    }
    this.toastEl.textContent = text;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl?.remove();
      this.toastEl = null;
    }, 3000);
  }

  private bindNetworkHandlers(): void {
    this.net.onKick = (reason) => {
      this.inGame = false;
      this.showLoginView(reason);
    };

    this.net.on(S2C.Kick, (_, body) => {
      const reason = new PacketReader(body).str();
      this.net.markKicked(reason);
    });

    this.net.on(S2C.Notice, (_, body) => {
      const text = new PacketReader(body).str();
      this.showToast(text);
    });

    this.net.on(S2C.Welcome, (_, body) => {
      const r = new PacketReader(body);
      this.selfId = r.u32();
      this.roleName = r.str();
      this.sect = r.u8();
      r.u8(); // head
      this.level = r.u16();
      this.sceneState.sceneId = r.u32();
      const x = r.i16();
      const y = r.i16();
      const skCount = r.u16();
      if (skCount > 0) this.primarySkillId = r.u32();
      this.sceneState.selfId = this.selfId;
      this.sceneState.camX = x;
      this.sceneState.camY = y;
      this.sceneState.entities = [{
        id: this.selfId,
        kind: 'player',
        name: this.roleName,
        x,
        y,
        hp: this.hp,
        maxHp: this.maxHp,
        sect: this.sect,
        level: this.level,
        isSelf: true,
      }];
    });

    this.net.on(S2C.ItemDefs, (_, body) => {
      const r = new PacketReader(body);
      const count = r.u16();
      for (let i = 0; i < count; i++) {
        const id = r.u32();
        const name = r.str();
        const kind = r.str();
        const value = r.i32();
        const price = r.u32();
        r.u16(); // minLevel
        this.itemDefs.set(id, { id, name, kind, value, price });
      }
    });

    this.net.on(S2C.EnterScene, (_, body) => {
      const r = new PacketReader(body);
      const sceneId = r.u32();
      const name = r.str();
      const w = r.u16();
      const h = r.u16();
      const x = r.i16();
      const y = r.i16();
      const safe = r.u8() !== 0;
      const pCount = r.u8();
      const portals = [];
      for (let i = 0; i < pCount; i++) {
        portals.push({ id: r.u32(), x: r.i16(), y: r.i16(), targetScene: r.u32(), label: r.str() });
      }
      const selfEnt = this.sceneState.entities.find((e) => e.isSelf);
      this.sceneState = {
        ...this.sceneState,
        sceneId,
        sceneName: name,
        width: w,
        height: h,
        safeZone: safe,
        camX: x,
        camY: y,
        portals,
        obstacles:
          sceneId === 20002
            ? [
                { x: 20, y: 15, w: 7, h: 5 },
                { x: 37, y: 15, w: 7, h: 5 },
                { x: 20, y: 44, w: 7, h: 5 },
                { x: 37, y: 44, w: 7, h: 5 },
              ]
            : [
                { x: 14, y: 12, w: 6, h: 4 },
                { x: 42, y: 18, w: 5, h: 7 },
                { x: 18, y: 40, w: 8, h: 3 },
                { x: 44, y: 42, w: 6, h: 5 },
              ],
        entities: selfEnt ? [{ ...selfEnt, x, y }] : [],
      };
      this.net.send(C2S.SceneReady, (wr) => wr.u32(sceneId));
      this.inGame = true;
      this.mountGameHud();
    });

    this.net.on(S2C.EntityEnter, (_, body) => {
      const r = new PacketReader(body);
      const id = r.u32();
      const kindCode = r.u8();
      const x = r.i16();
      const y = r.i16();
      const name = r.str();
      const level = r.u16();
      const hp = r.i32();
      const maxHp = r.i32();
      const sect = r.u8();
      const isBoss = r.u8() !== 0;
      const kind: RenderEntity['kind'] =
        kindCode === 1 ? 'player' : kindCode === 2 ? 'monster' : kindCode === 3 ? 'npc' : 'drop';
      const idx = this.sceneState.entities.findIndex((e) => e.id === id);
      const ent: RenderEntity = { id, kind, name, x, y, hp, maxHp, sect, level, isBoss, isSelf: id === this.selfId };
      if (idx >= 0) this.sceneState.entities[idx] = ent;
      else this.sceneState.entities.push(ent);
    });

    this.net.on(S2C.EntityLeave, (_, body) => {
      const id = new PacketReader(body).u32();
      this.sceneState.entities = this.sceneState.entities.filter((e) => e.id !== id);
    });

    this.net.on(S2C.EntityStop, (_, body) => {
      const r = new PacketReader(body);
      const id = r.u32();
      const x = r.i16();
      const y = r.i16();
      const e = this.sceneState.entities.find((ent) => ent.id === id);
      if (e) {
        e.x = x;
        e.y = y;
        if (e.isSelf) {
          this.sceneState.camX = x;
          this.sceneState.camY = y;
        }
      }
    });

    this.net.on(S2C.EntityPos, (_, body) => {
      const r = new PacketReader(body);
      const id = r.u32();
      const x = r.i16();
      const y = r.i16();
      const e = this.sceneState.entities.find((ent) => ent.id === id);
      if (e) {
        e.x = x;
        e.y = y;
        if (e.isSelf) {
          this.sceneState.camX = x;
          this.sceneState.camY = y;
        }
      }
    });

    this.net.on(S2C.EntityWalk, (_, body) => {
      const r = new PacketReader(body);
      const id = r.u32();
      const x = r.i16();
      const y = r.i16();
      const e = this.sceneState.entities.find((ent) => ent.id === id);
      if (e) {
        e.x = x;
        e.y = y;
        if (e.isSelf) {
          this.sceneState.camX = x;
          this.sceneState.camY = y;
        }
      }
    });

    this.net.on(S2C.JumpFly, (_, body) => {
      const r = new PacketReader(body);
      const id = r.u32();
      const x = r.i16();
      const y = r.i16();
      const e = this.sceneState.entities.find((ent) => ent.id === id);
      if (e) {
        e.x = x;
        e.y = y;
        if (e.isSelf) {
          this.sceneState.camX = x;
          this.sceneState.camY = y;
        }
      }
    });

    this.net.on(S2C.JumpPp, (_, body) => {
      this.pp = new PacketReader(body).u16();
      this.syncHudBars();
    });

    this.net.on(S2C.SelfAttr, (_, body) => {
      const r = new PacketReader(body);
      r.u32(); // id
      this.level = r.u16();
      this.exp = r.u32();
      this.expMax = r.u32();
      this.hp = r.i32();
      this.maxHp = r.i32();
      this.mp = r.i32();
      this.maxMp = r.i32();
      this.pp = r.u16();
      this.maxPp = r.u16();
      this.chanKhi = r.u32();
      this.freePoints = r.u16();
      this.atk = r.i32();
      this.def = r.i32();
      this.syncHudBars();
    });

    this.net.on(S2C.Wallet, (_, body) => {
      const r = new PacketReader(body);
      this.copper = r.u32();
      this.gold = r.u32();
      this.boundGold = r.u32();
    });

    this.net.on(S2C.BagSnapshot, (_, body) => {
      const r = new PacketReader(body);
      this.bagCapacity = r.u16();
      const n = r.u16();
      this.bagItems = [];
      for (let i = 0; i < n; i++) {
        this.bagItems.push({ slot: r.u16(), itemId: r.u32(), count: r.u16(), bound: r.u8() !== 0 });
      }
      if (this.activePanel === 'bag') this.renderActivePanel();
    });

    this.net.on(S2C.Attack, (_, body) => {
      const r = new PacketReader(body);
      r.u32(); // attacker
      const tgt = r.u32();
      r.i32(); // skill
      r.i32(); // dmg
      r.u8();  // flags
      const newHp = r.i32();
      const ent = this.sceneState.entities.find((e) => e.id === tgt);
      if (ent) {
        ent.hp = newHp;
        this.sceneState.attackFx.push({
          x: ent.x,
          y: ent.y,
          color: [1, 0.85, 0.3, 1],
          bornAt: performance.now(),
          ttlMs: 320,
        });
      }
    });

    this.net.on(S2C.EntityDead, (_, body) => {
      const id = new PacketReader(body).u32();
      if (id !== this.selfId) {
        this.sceneState.entities = this.sceneState.entities.filter((e) => e.id !== id);
      }
    });

    this.net.on(S2C.DeathRecap, (_, body) => {
      const r = new PacketReader(body);
      r.u32();
      const killer = r.str();
      const dmg = r.i32();
      this.lastDeathText = `Bạn bị hạ gục bởi [${killer}] (${dmg} sát thương). Đang hồi sinh về Tương Dương...`;
      this.openPanel('death');
    });

    this.net.on(S2C.EntityHp, (_, body) => {
      const r = new PacketReader(body);
      const id = r.u32();
      const hp = r.i32();
      const maxHp = r.i32();
      if (id === this.selfId) {
        this.hp = hp;
        this.maxHp = maxHp;
        this.syncHudBars();
      }
    });

    this.net.on(S2C.EntityMp, (_, body) => {
      const r = new PacketReader(body);
      const id = r.u32();
      const mp = r.i32();
      const maxMp = r.i32();
      if (id === this.selfId) {
        this.mp = mp;
        this.maxMp = maxMp;
        this.syncHudBars();
      }
    });

    this.net.on(S2C.PveCombo, (_, body) => {
      this.pveCombo = new PacketReader(body).u32();
      this.syncHudBars();
    });

    this.net.on(S2C.Chat, (_, body) => {
      const r = new PacketReader(body);
      r.u8(); // ch
      r.u32(); // id
      const sender = r.str();
      const text = r.str();
      this.chatLines.push(`[${sender}]: ${text}`);
      if (this.chatLines.length > 40) this.chatLines.shift();
      if (this.hudRefs.chat) {
        this.hudRefs.chat.textContent = '';
        for (const line of this.chatLines.slice(-12)) {
          const div = document.createElement('div');
          div.textContent = line;
          this.hudRefs.chat.appendChild(div);
        }
        this.hudRefs.chat.scrollTop = this.hudRefs.chat.scrollHeight;
      }
    });

    this.net.on(S2C.Ping, (_, body) => {
      const serverTs = new PacketReader(body).f64();
      this.net.send(C2S.Pong, (w) => w.f64(serverTs));
    });

    this.renderer.onCanvasClick = (tx, ty, hitEntityId) => {
      if (!this.inGame) return;
      if (hitEntityId !== null) {
        const target = this.sceneState.entities.find((e) => e.id === hitEntityId);
        if (target?.kind === 'monster') {
          this.net.send(C2S.Cast, (w) => w.u32(this.primarySkillId).u32(target.id).i16(target.x).i16(target.y));
          return;
        }
      }
      const portal = this.sceneState.portals.find((p) => Math.hypot(p.x - tx, p.y - ty) <= 2.5);
      if (portal) {
        this.net.send(C2S.Transport, (w) => w.u32(portal.id));
        return;
      }
      const selfEnt = this.sceneState.entities.find((e) => e.isSelf);
      if (selfEnt) {
        const dist = Math.hypot(tx - selfEnt.x, ty - selfEnt.y);
        if (dist > 2.5) {
          this.net.send(C2S.Jump, (w) => w.i16(tx).i16(ty));
        } else {
          this.net.send(C2S.Stop, (w) => w.i16(tx).i16(ty));
        }
      }
    };
  }

  private bindHotkeys(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.inGame) return;
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k === 'c') this.togglePanel('char');
      else if (k === 'b') this.togglePanel('bag');
      else if (k === 'm') this.togglePanel('map');
      else if (k === 's') this.togglePanel('settings');
      else if (k === 'x') {
        this.sitting = !this.sitting;
        this.net.send(C2S.Sit, (w) => w.u8(this.sitting ? 1 : 0));
      } else if (k === 'z') {
        this.toggleAuto();
      } else if (k === 'escape') {
        this.closePanel();
      }
    });
  }

  private toggleAuto(): void {
    this.autoEnabled = !this.autoEnabled;
    this.net.send(C2S.AutoToggle, (w) => w.u8(this.autoEnabled ? 1 : 0));
    if (this.hudRefs.autoBtn) {
      this.hudRefs.autoBtn.textContent = this.autoEnabled ? 'Tự đánh: BẬT (Z)' : 'Tự đánh (Z)';
    }
  }

  private showLoginView(initialError = ''): void {
    this.uiRoot.textContent = '';
    const wrap = document.createElement('div');
    wrap.className = 'overlay-center';

    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <h1 class="title">Võ Lâm Chi Mộng</h1>
      <p class="subtitle">Client v2 · WebGL2 + Web Workers · Bảo mật đa lớp</p>
      <div class="field"><label>Tài khoản</label><input id="f-user" maxlength="32" autocomplete="username" placeholder="vd: hao2026" /></div>
      <div class="field"><label>Mật khẩu</label><input id="f-pass" type="password" maxlength="128" autocomplete="current-password" placeholder="Tối thiểu 8 ký tự" /></div>
      <div class="err" id="f-err"></div>
      <div class="row" style="justify-content:space-between;margin-top:8px;">
        <button class="btn" id="btn-login" style="flex:1;">Đăng nhập</button>
        <button class="btn secondary" id="btn-reg" style="flex:1;">Đăng ký mới</button>
      </div>
    `;
    wrap.appendChild(card);
    this.uiRoot.appendChild(wrap);

    const errEl = card.querySelector('#f-err') as HTMLElement;
    errEl.textContent = initialError;
    const userEl = card.querySelector('#f-user') as HTMLInputElement;
    const passEl = card.querySelector('#f-pass') as HTMLInputElement;

    card.querySelector('#btn-login')!.addEventListener('click', async () => {
      errEl.textContent = 'Đang đăng nhập...';
      try {
        const { servers } = await this.portal.loginPortal(userEl.value.trim(), passEl.value, false);
        const srv = servers[0]!;
        const entered = await this.portal.enterServer(srv.id);
        this.showChannelView(srv.name, entered.channels, entered.roles);
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : 'Lỗi đăng nhập';
      }
    });

    card.querySelector('#btn-reg')!.addEventListener('click', async () => {
      errEl.textContent = 'Đang xác thực chống bot & tạo tài khoản...';
      try {
        await this.portal.register(userEl.value.trim(), passEl.value);
        errEl.className = 'ok';
        errEl.textContent = 'Đăng ký thành công! Bấm "Đăng nhập" để vào game.';
      } catch (err) {
        errEl.className = 'err';
        errEl.textContent = err instanceof Error ? err.message : 'Lỗi đăng ký';
      }
    });
  }

  private showChannelView(serverName: string, channels: ChannelDto[], roles: RoleSummaryDto[]): void {
    this.uiRoot.textContent = '';
    const wrap = document.createElement('div');
    wrap.className = 'overlay-center';
    const card = document.createElement('div');
    card.className = 'card wide';
    const h = document.createElement('h1');
    h.className = 'title';
    h.textContent = `Chọn Kênh — ${serverName}`;
    card.appendChild(h);

    const grid = document.createElement('div');
    grid.className = 'grid-4';
    grid.style.margin = '14px 0';
    for (const ch of channels) {
      const btn = document.createElement('div');
      btn.className = `slot-card ${ch.id === this.channelId ? 'active' : ''}`;
      btn.textContent = `${ch.name}\n${ch.online}/${ch.capacity} · Nhanh`;
      btn.style.whiteSpace = 'pre-line';
      btn.addEventListener('click', async () => {
        this.channelId = ch.id;
        const wsPath = await this.portal.selectChannel(ch.id);
        this.showCharacterView(wsPath, roles);
      });
      grid.appendChild(btn);
    }
    card.appendChild(grid);
    wrap.appendChild(card);
    this.uiRoot.appendChild(wrap);
  }

  private async showCharacterView(wsPath: string, roles: RoleSummaryDto[]): Promise<void> {
    this.uiRoot.textContent = '';
    const wrap = document.createElement('div');
    wrap.className = 'overlay-center';
    const card = document.createElement('div');
    card.className = 'card wide';
    card.innerHTML = `<h1 class="title">Chọn / Tạo Nhân Vật (Kênh ${this.channelId})</h1>`;

    const grid = document.createElement('div');
    grid.className = 'grid-2';
    grid.style.margin = '12px 0';
    let selectedRoleId = roles[0]?.id ?? 0;

    const renderSlots = () => {
      grid.textContent = '';
      for (const r of roles) {
        const el = document.createElement('div');
        el.className = `slot-card ${r.id === selectedRoleId ? 'active' : ''}`;
        const strong = document.createElement('strong');
        strong.textContent = r.name;
        const sub = document.createElement('div');
        sub.style.cssText = 'font-size:12px;color:#94a3b8;';
        sub.textContent = `Cấp ${r.level} · ${r.sectName}`;
        el.append(strong, sub);
        el.addEventListener('click', () => {
          selectedRoleId = r.id;
          renderSlots();
        });
        grid.appendChild(el);
      }
    };
    renderSlots();
    card.appendChild(grid);

    const createBox = document.createElement('div');
    createBox.className = 'row wrap';
    createBox.style.marginTop = '10px';
    const nameInput = document.createElement('input');
    nameInput.placeholder = 'Tên nhân vật mới';
    nameInput.style.cssText = 'flex:1;padding:8px;border-radius:8px;background:#020617;color:#fff;border:1px solid #475569;';
    const sectSel = document.createElement('select');
    sectSel.style.cssText = 'padding:8px;border-radius:8px;background:#020617;color:#fff;border:1px solid #475569;';
    for (const sid of PLAYABLE_SECTS) {
      const opt = document.createElement('option');
      opt.value = String(sid);
      opt.textContent = SECT_NAMES[sid] ?? `Phái ${sid}`;
      sectSel.appendChild(opt);
    }
    const rndBtn = document.createElement('button');
    rndBtn.className = 'btn secondary small';
    rndBtn.textContent = 'Ngẫu nhiên';
    rndBtn.addEventListener('click', async () => {
      nameInput.value = await this.portal.randomName();
    });
    const addBtn = document.createElement('button');
    addBtn.className = 'btn secondary';
    addBtn.textContent = 'Tạo mới';
    addBtn.addEventListener('click', async () => {
      const role = await this.portal.createRole(nameInput.value || (await this.portal.randomName()), Number(sectSel.value), 1, 1);
      roles = await this.portal.listRoles();
      selectedRoleId = role.id;
      renderSlots();
    });
    createBox.append(nameInput, sectSel, rndBtn, addBtn);
    card.appendChild(createBox);

    const actions = document.createElement('div');
    actions.className = 'row';
    actions.style.cssText = 'margin-top:16px;justify-content:flex-end;';
    const delBtn = document.createElement('button');
    delBtn.className = 'btn danger';
    delBtn.textContent = 'Xóa mềm';
    delBtn.addEventListener('click', async () => {
      if (!selectedRoleId) return;
      await this.portal.deleteRole(selectedRoleId);
      roles = await this.portal.listRoles();
      selectedRoleId = roles[0]?.id ?? 0;
      renderSlots();
    });
    const enterBtn = document.createElement('button');
    enterBtn.className = 'btn';
    enterBtn.textContent = 'Xuất Chiến Giang Hồ';
    enterBtn.addEventListener('click', async () => {
      if (!selectedRoleId) {
        const auto = await this.portal.createRole(await this.portal.randomName(), Number(sectSel.value), 1, 1);
        selectedRoleId = auto.id;
      }
      await this.net.connect(wsPath);
      this.net.send(C2S.Hello, (w) => w.str(this.portal.gameToken!).u32(selectedRoleId));
    });
    actions.append(delBtn, enterBtn);
    card.appendChild(actions);

    wrap.appendChild(card);
    this.uiRoot.appendChild(wrap);
  }

  private mountGameHud(): void {
    this.uiRoot.textContent = '';

    // Top-left unit frame
    const tl = document.createElement('div');
    tl.className = 'hud-top-left';
    tl.innerHTML = `
      <div style="font-weight:700;color:var(--gold);font-size:14px;" id="h-title"></div>
      <div class="bar"><div class="bar-fill bar-hp" id="h-hp"></div></div>
      <div class="bar"><div class="bar-fill bar-mp" id="h-mp"></div></div>
      <div class="bar"><div class="bar-fill bar-pp" id="h-pp"></div></div>
      <div style="font-size:11px;color:var(--muted);margin-top:4px;" id="h-stats"></div>
    `;
    this.hudRefs.hp = tl.querySelector('#h-hp') as HTMLElement;
    this.hudRefs.mp = tl.querySelector('#h-mp') as HTMLElement;
    this.hudRefs.pp = tl.querySelector('#h-pp') as HTMLElement;
    this.hudRefs.stats = tl.querySelector('#h-stats') as HTMLElement;
    (tl.querySelector('#h-title') as HTMLElement).textContent = `${this.roleName} · ${SECT_NAMES[this.sect] ?? ''}`;
    this.uiRoot.appendChild(tl);

    // Top-right telemetry & minimap info
    const tr = document.createElement('div');
    tr.className = 'hud-top-right';
    this.hudRefs.meta = tr;
    this.uiRoot.appendChild(tr);

    // Bottom-left compact chat
    const bl = document.createElement('div');
    bl.className = 'hud-bottom-left';
    const log = document.createElement('div');
    log.className = 'chat-log';
    this.hudRefs.chat = log;
    const chatRow = document.createElement('div');
    chatRow.className = 'row';
    const input = document.createElement('input');
    input.placeholder = 'Chat thế giới...';
    input.style.cssText = 'flex:1;padding:6px 8px;border-radius:6px;background:#020617;color:#fff;border:1px solid #475569;font-size:12px;';
    const sendBtn = document.createElement('button');
    sendBtn.className = 'btn small';
    sendBtn.textContent = 'Gửi';
    const sendChat = () => {
      const txt = input.value.trim();
      if (!txt) return;
      this.net.send(C2S.Chat, (w) => w.u8(2).str(txt));
      input.value = '';
    };
    sendBtn.addEventListener('click', sendChat);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });
    chatRow.append(input, sendBtn);
    bl.append(log, chatRow);
    this.uiRoot.appendChild(bl);

    // Bottom-right clean non-occluded HUD bar
    const br = document.createElement('div');
    br.className = 'hud-bottom-right';
    const mkBtn = (label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.className = 'btn secondary small';
      b.textContent = label;
      b.addEventListener('click', fn);
      return b;
    };
    const autoBtn = mkBtn('Tự đánh (Z)', () => this.toggleAuto());
    this.hudRefs.autoBtn = autoBtn;
    br.append(
      autoBtn,
      mkBtn('Đả tọa (X)', () => {
        this.sitting = !this.sitting;
        this.net.send(C2S.Sit, (w) => w.u8(this.sitting ? 1 : 0));
      }),
      mkBtn('Nhân vật (C)', () => this.togglePanel('char')),
      mkBtn('Hành lý (B)', () => this.togglePanel('bag')),
      mkBtn('Bản đồ (M)', () => this.togglePanel('map')),
      mkBtn('Thiết lập (S)', () => this.togglePanel('settings')),
    );
    this.uiRoot.appendChild(br);

    this.syncHudBars();
  }

  private syncHudBars(): void {
    if (this.hudRefs.hp) this.hudRefs.hp.style.width = `${Math.max(0, Math.min(100, (this.hp / Math.max(1, this.maxHp)) * 100))}%`;
    if (this.hudRefs.mp) this.hudRefs.mp.style.width = `${Math.max(0, Math.min(100, (this.mp / Math.max(1, this.maxMp)) * 100))}%`;
    if (this.hudRefs.pp) this.hudRefs.pp.style.width = `${Math.max(0, Math.min(100, (this.pp / Math.max(1, this.maxPp)) * 100))}%`;
    if (this.hudRefs.stats) {
      this.hudRefs.stats.textContent = `LV ${this.level} · HP ${this.hp}/${this.maxHp} · MP ${this.mp}/${this.maxMp} · Liên trảm ${this.pveCombo}`;
    }
  }

  private togglePanel(p: GameApp['activePanel']): void {
    if (this.activePanel === p) this.closePanel();
    else this.openPanel(p);
  }

  private openPanel(p: GameApp['activePanel']): void {
    this.activePanel = p;
    this.renderActivePanel();
  }

  private closePanel(): void {
    this.activePanel = 'none';
    this.panelEl?.remove();
    this.panelEl = null;
  }

  private renderActivePanel(): void {
    this.panelEl?.remove();
    if (this.activePanel === 'none') return;

    const panel = document.createElement('div');
    panel.className = 'lazy-panel';
    const header = document.createElement('div');
    header.className = 'panel-header';
    const title = document.createElement('h3');
    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn secondary small';
    closeBtn.textContent = 'Đóng (Esc)';
    closeBtn.addEventListener('click', () => this.closePanel());
    header.append(title, closeBtn);
    panel.appendChild(header);

    if (this.activePanel === 'char') {
      title.textContent = `Nhân vật — ${this.roleName}`;
      const info = document.createElement('div');
      info.style.fontSize = '13px';
      info.style.lineHeight = '1.8';
      const rows = [
        `Môn phái: ${SECT_NAMES[this.sect] ?? ''}`,
        `Cấp độ: ${this.level} (${this.exp}/${this.expMax} EXP)`,
        `Tấn công: ${this.atk} · Phòng thủ: ${this.def}`,
        `Chân khí: ${this.chanKhi} · Điểm tiềm năng: ${this.freePoints}`,
        `Ví: Đồng ${this.copper} · Vàng ${this.gold} · Vàng khóa ${this.boundGold}`,
      ];
      for (const text of rows) {
        const d = document.createElement('div');
        d.textContent = text;
        info.appendChild(d);
      }
      panel.appendChild(info);
    } else if (this.activePanel === 'bag') {
      title.textContent = `Hành lý (${this.bagItems.length}/${this.bagCapacity})`;
      const list = document.createElement('div');
      list.style.display = 'flex';
      list.style.flexDirection = 'column';
      list.style.gap = '6px';
      for (const it of this.bagItems) {
        const meta = this.itemDefs.get(it.itemId);
        const row = document.createElement('div');
        row.className = 'row';
        row.style.cssText = 'justify-content:space-between;background:#020617;padding:8px;border-radius:8px;';
        const lbl = document.createElement('span');
        lbl.textContent = `${meta?.name ?? `Vật phẩm #${it.itemId}`} ×${it.count}`;
        row.appendChild(lbl);
        const useBtn = document.createElement('button');
        useBtn.className = 'btn small';
        useBtn.textContent = meta?.kind === 'weapon' || meta?.kind === 'armor' ? 'Mặc' : 'Dùng';
        useBtn.addEventListener('click', () => {
          const op = meta?.kind === 'weapon' || meta?.kind === 'armor' ? C2S.EquipItem : C2S.UseItem;
          this.net.send(op, (w) => w.u16(it.slot).u32(it.itemId));
        });
        row.appendChild(useBtn);
        list.appendChild(row);
      }
      const buyBtn = document.createElement('button');
      buyBtn.className = 'btn secondary small';
      buyBtn.style.marginTop = '10px';
      buyBtn.textContent = 'Mua 1 Kim Sang Dược (80 Đồng)';
      buyBtn.addEventListener('click', () => {
        this.net.send(C2S.BuyItem, (w) => w.u32(101).u16(1).str(`ui-${Date.now()}`));
      });
      panel.append(list, buyBtn);
    } else if (this.activePanel === 'map') {
      title.textContent = `Bản đồ — ${this.sceneState.sceneName}`;
      const row = document.createElement('div');
      row.className = 'row wrap';
      for (const [id, label] of [[20001, 'Chung Nam Sơn 2'], [20002, 'Tương Dương']] as const) {
        const b = document.createElement('button');
        b.className = 'btn small';
        b.textContent = `Dịch chuyển: ${label}`;
        b.addEventListener('click', () => {
          this.net.send(C2S.Teleport, (w) => w.u32(id));
          this.closePanel();
        });
        row.appendChild(b);
      }
      panel.appendChild(row);
    } else if (this.activePanel === 'settings') {
      title.textContent = 'Thiết lập & Tối ưu hiệu năng';
      const s = this.renderer.getSettings();
      const box = document.createElement('div');
      box.style.display = 'flex';
      box.style.flexDirection = 'column';
      box.style.gap = '10px';

      const afkLbl = document.createElement('label');
      afkLbl.className = 'row';
      const afkChk = document.createElement('input');
      afkChk.type = 'checkbox';
      afkChk.checked = s.ultraLiteAfk;
      afkChk.addEventListener('change', () => this.renderer.updateSettings({ ultraLiteAfk: afkChk.checked }));
      afkLbl.append(afkChk, document.createTextNode(' Treo máy siêu nhẹ (5 FPS, ẩn hiệu ứng)'));

      const fpsSel = document.createElement('select');
      for (const [val, txt] of [[0, 'Không giới hạn FPS'], [60, '60 FPS'], [30, '30 FPS']] as const) {
        const o = document.createElement('option');
        o.value = String(val);
        o.textContent = txt;
        if (s.fpsCap === val) o.selected = true;
        fpsSel.appendChild(o);
      }
      fpsSel.addEventListener('change', () => this.renderer.updateSettings({ fpsCap: Number(fpsSel.value) as 0 | 60 | 30 }));

      box.append(afkLbl, fpsSel);
      panel.appendChild(box);
    } else if (this.activePanel === 'death') {
      title.textContent = 'Nguyên nhân tử trận';
      const p = document.createElement('p');
      p.textContent = this.lastDeathText;
      panel.appendChild(p);
    }

    this.panelEl = panel;
    this.uiRoot.appendChild(panel);
  }
}
