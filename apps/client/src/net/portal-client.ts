export interface ChannelDto {
  id: number;
  name: string;
  capacity: number;
  online: number;
  status: number;
  ws: string;
}

export interface ServerDto {
  id: number;
  no: number;
  name: string;
  status: number;
  capacity: number;
  online: number;
  http: string;
  ws: string;
  game: string;
  channels: ChannelDto[];
}

export interface RoleSummaryDto {
  id: number;
  name: string;
  sect: number;
  sectName: string;
  head: number;
  sex: number;
  level: number;
  scene: number;
  x: number;
  y: number;
  copper: number;
  gold: number;
  boundGold: number;
  deletedAt: number | null;
}

function bytesToB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function countZeroBits(buf: Uint8Array): number {
  let bits = 0;
  for (const b of buf) {
    if (b === 0) {
      bits += 8;
      continue;
    }
    for (let i = 7; i >= 0; i--) {
      if ((b & (1 << i)) === 0) bits++;
      else return bits;
    }
  }
  return bits;
}

export class PortalClient {
  portalToken: string | null = null;
  gameToken: string | null = null;
  account = '';
  dataVersion = 'vlcm-v2-20261229';
  sessionAssetKey: ArrayBuffer | null = null;

  private async req<T>(url: string, init: RequestInit = {}, token?: string | null): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, { ...init, cache: 'no-store', headers });
    const data = (await res.json()) as T & { ok?: boolean; error?: string };
    if (!res.ok) {
      throw new Error(data.error ?? `HTTP ${res.status}`);
    }
    return data;
  }

  async solvePowIfNeeded(): Promise<string | undefined> {
    const { challenge } = await this.req<{
      ok: boolean;
      challenge: { provider: string; nonce?: string; difficulty?: number; exp?: number; sig?: string };
    }>('/api/captcha/challenge');
    if (challenge.provider !== 'pow' || !challenge.nonce || !challenge.exp || !challenge.sig) {
      return undefined;
    }
    const diff = challenge.difficulty ?? 12;
    const enc = new TextEncoder();
    for (let sol = 0; sol < 200_000; sol++) {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`${challenge.nonce}:${sol}`)));
      if (countZeroBits(hash) >= diff) {
        return `${challenge.nonce}.${challenge.exp}.${challenge.sig}.${sol}`;
      }
    }
    throw new Error('Không giải được PoW CAPTCHA');
  }

  async register(account: string, password: string): Promise<void> {
    const captchaToken = await this.solvePowIfNeeded();
    await this.req('/lapi/register', {
      method: 'POST',
      body: JSON.stringify({ account, password, captchaToken }),
    });
  }

  async loginPortal(account: string, password: string, remember: boolean): Promise<{ servers: ServerDto[] }> {
    const data = await this.req<{ ok: true; token: string; account: string; servers: ServerDto[] }>('/lapi/login', {
      method: 'POST',
      body: JSON.stringify({ account, password, remember }),
    });
    this.portalToken = data.token;
    this.account = data.account;
    return { servers: data.servers };
  }

  async enterServer(serverId: number): Promise<{ channels: ChannelDto[]; roles: RoleSummaryDto[]; ws: string }> {
    const { ticket } = await this.req<{ ok: true; ticket: string }>(
      '/lapi/ticket',
      { method: 'POST', body: JSON.stringify({ server: serverId }) },
      this.portalToken,
    );
    const data = await this.req<{
      ok: true;
      token: string;
      channels: ChannelDto[];
      roles: RoleSummaryDto[];
      dataVersion: string;
      ws: string;
    }>(`/server/${serverId}/api/login`, {
      method: 'POST',
      body: JSON.stringify({ ticket }),
    });
    this.gameToken = data.token;
    this.dataVersion = data.dataVersion;
    await this.exchangeSessionAssetKey().catch(() => {});
    return { channels: data.channels, roles: data.roles, ws: data.ws };
  }

  /**
   * ECDH P-256 + HKDF-SHA256 session asset key exchange via WebCrypto API.
   */
  async exchangeSessionAssetKey(): Promise<void> {
    if (!this.gameToken || !crypto.subtle) return;
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const spki = await crypto.subtle.exportKey('spki', kp.publicKey);
    const data = await this.req<{
      ok: true;
      serverPublicKeySpkiB64: string;
      saltB64: string;
      info: string;
    }>(
      '/api/v2/data-key',
      { method: 'POST', body: JSON.stringify({ clientPublicKeySpkiB64: bytesToB64(spki) }) },
      this.gameToken,
    );
    const serverPub = await crypto.subtle.importKey(
      'spki',
      b64ToBytes(data.serverPublicKeySpkiB64) as BufferSource,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
    const sharedBits = await crypto.subtle.deriveBits({ name: 'ECDH', public: serverPub }, kp.privateKey, 256);
    const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveBits']);
    this.sessionAssetKey = await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: b64ToBytes(data.saltB64) as BufferSource,
        info: new TextEncoder().encode(data.info),
      },
      hkdfKey,
      256,
    );
  }

  async selectChannel(channel: number): Promise<string> {
    const res = await this.req<{ ok: true; ws: string }>(
      '/api/channel/select',
      { method: 'POST', body: JSON.stringify({ channel }) },
      this.gameToken,
    );
    return res.ws;
  }

  async listRoles(): Promise<RoleSummaryDto[]> {
    const res = await this.req<{ ok: true; roles: RoleSummaryDto[] }>(
      '/api/role/list',
      { method: 'POST', body: '{}' },
      this.gameToken,
    );
    return res.roles;
  }

  async listDeletedRoles(): Promise<RoleSummaryDto[]> {
    const res = await this.req<{ ok: true; roles: RoleSummaryDto[] }>(
      '/api/role/deleted',
      { method: 'POST', body: '{}' },
      this.gameToken,
    );
    return res.roles;
  }

  async randomName(): Promise<string> {
    const res = await this.req<{ ok: true; name: string }>(
      '/api/role/random-name',
      { method: 'POST', body: '{}' },
      this.gameToken,
    );
    return res.name;
  }

  async createRole(name: string, sect: number, head: number, sex: number): Promise<RoleSummaryDto> {
    const res = await this.req<{ ok: true; role: RoleSummaryDto }>(
      '/api/role/create',
      { method: 'POST', body: JSON.stringify({ name, sect, head, sex }) },
      this.gameToken,
    );
    return res.role;
  }

  async deleteRole(roleId: number): Promise<void> {
    await this.req('/api/role/delete', { method: 'POST', body: JSON.stringify({ roleId }) }, this.gameToken);
  }

  async restoreRole(roleId: number): Promise<void> {
    await this.req('/api/role/restore', { method: 'POST', body: JSON.stringify({ roleId }) }, this.gameToken);
  }
}
