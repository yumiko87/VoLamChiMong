# Kiến trúc Tổng thể — VoLamChiMong

## 1. Triết lý thiết kế
- **Optimization-First:** WebGL2 batched rendering, Web Workers giải mã asset off-main-thread, Lazy-Mounted HUD `<500` DOM nodes, `zstd` HTTP compression, WS frame batching + dedup, dirty-role delta checkpointing, `ultraLiteAfk` 5 FPS.
- **Security-First (Defense-in-Depth):** Zero-Secrets-in-Git, TLS 1.3/WSS/HSTS/CSP, `scrypt` + `timingSafeEqual`, single-use HMAC ticket, ECDH P-256 + HKDF-SHA256 asset key, Ed25519 manifest, server-authoritative `WalkGuard` + cooldown/range, double-entry `EconomyLedger` + ordered locks, loopback audited Admin API.
- **Dual-Mode Runtime:**
  - **Production (Podman / Linux):** Tách `portal-api`, nhiều `game-server` channel worker (`CHANNEL_ID=1..4`), `nginx` TLS 1.3 + CDN tách biệt, `mysql:8.4`, `redis:7-alpine`.
  - **Local / Offline Dev (`npm run dev` / `.\run.ps1`):** Gộp toàn bộ vào 1 tiến trình duy nhất với `MemoryJsonPortalStore` (atomic rename), 4 kênh logic và Procedural WebGL2 Fallback.

## 2. Sơ đồ kiến trúc đa kênh

```mermaid
flowchart LR
  subgraph Edge["Tầng Biên & CDN Tách Biệt"]
    C2["Client v2 (Vite + TS)<br/>WebGL2 + Web Workers + Lazy HUD"]
    CL["Legacy Client 7c1bebf98598<br/>(Tương thích wire 6-byte)"]
    NG["Nginx TLS 1.3 / HTTP2<br/>HSTS + CSP + 64KiB + Rate Limit"]
    CDN["Isolated Immutable CDN<br/>.vres / .vdat / Signed Manifest"]
  end

  subgraph Services["Backend Services (Node.js 22+/26 TypeScript)"]
    PA["apps/portal-api<br/>Auth + zstd + 4-Channel Dir<br/>v1 Ticket + ECDH/HKDF + CAPTCHA"]
    G1["apps/game-server (Kênh 1)<br/>WS Binary + AOI 32x32 + VMAP"]
    G2["apps/game-server (Kênh 2..4)<br/>Independent Channel Workers"]
    XS["Cross-Server Worker (Phase 3)<br/>Hoa Sơn / Liên Đấu 3vs3 / Thành Chiến"]
    AD["Internal Admin API<br/>Loopback + RBAC + CSRF + Audit"]
  end

  subgraph Data["Lưu trữ & Điều phối"]
    RD[("Redis 7<br/>Hashed Sessions & Tickets<br/>Sliding Rate Limit & Locks<br/>Cross-Channel Pub/Sub")]
    DB[("MySQL 8.4<br/>accounts / characters (soft-delete)<br/>dirty-role delta + economy_ledger<br/>audit_logs")]
    JF[("Atomic JSON Fallback<br/>(Local/Offline Zero-Setup)")]
  end

  C2 -- "HTTPS (zstd/gzip)" --> NG
  C2 -- "WSS /server/:id/ws?dv=..." --> NG
  C2 -- "HTTPS Immutable" --> CDN
  CL -. "Wire-Compatible" .-> NG

  NG -- "/lapi/*, /api/*" --> PA
  NG -- "/ws, /server/:id/ws" --> G1
  NG -- "/server/:id/ws" --> G2
  AD -. "Loopback / SSH Tunnel" .-> G1

  PA --> RD
  PA --> DB
  G1 --> RD
  G2 --> RD
  G1 --> DB
  G2 --> DB
  XS --> RD
  G1 -. "Local Mode" .-> JF
```

## 3. Cấu trúc Subsystem Plugin Registry (`apps/game-server`)
Mỗi tính năng được đóng gói theo chuẩn `GameplaySubsystem`:
```ts
export interface GameplaySubsystem {
  readonly name: string;
  handle(ctx: GameContext, ws: GameClientSocket, opcode: number, reader: PacketReader): Promise<boolean> | boolean;
  onLogin?(ctx: GameContext, ws: GameClientSocket): void;
  onLogout?(ctx: GameContext, ws: GameClientSocket): void;
  onTick?(ctx: GameContext, nowMs: number): void;
}
```

### Phase 1 (Đã triển khai đầy đủ)
1. `scene`: `S102`, AOI `S103`/`S104`, cổng dịch chuyển `C10051` (distance `<= 2`), dịch chuyển nhanh `C2040/2041`.
2. `movement`: `C3` Stop, `C10061` Walk qua `WalkGuard`, `C819` Khinh công Jump, `C355` Đả tọa (kiểm tra ô cờ bit 8).
3. `chat`: `C4` Chat đa kênh (`Scene`, `World`, `Whisper`, `Party`, `Guild`), rate-limit riêng, hook pub/sub xuyên kênh.
4. `combat`: `C6`/`C200` Cast, cooldown/MP/range server-authoritative, `S109` chuẩn (`flags |= 4` khi kết liễu), `S111` Death + `S118` DeathRecap + hồi sinh về Tương Dương (`20002`).
5. `monsters`: Sinh quái trên ô đi được, AI server-owned (lang thang `±4`, đuổi `<=12`, đánh `1.6s`), rớt đồ/EXP/Đồng, `S2380` PVE combo, hồi sinh đầy đủ vòng `leave/enter AOI` sau 5s.
6. `inventory-economy`: `S240`/`S241`/`S850`, dùng thuốc `C260`, mặc đồ `C261`, mua/bán `C262`/`C263`, nhặt đồ `C270` — mọi biến đổi tiền/đồ qua `LockManager` + `EconomyLedger`.
7. `auto`: `C1120`/`C1122` treo máy tự đánh & tự uống bình theo ngưỡng HP/MP.
8. `admin-api`: Loopback-only, `X-VLCM-Admin: 1`, `Host` DNS-rebind guard, RBAC bearer token `>=32` ký tự, lockout 15m sau 10 lần sai, live hot-refresh & `AuditLogger`.

### Blueprint mở rộng Phase 2 & Phase 3 (70+ Subsystem)
- **Tu luyện & Sức mạnh:** `kungfu` (Độc Cô Cửu Kiếm, Dịch Cân Kinh, Giáng Long Thập Bát Chưởng), `weapon` (Ám khí, Cung tiễn, Ống tiêu), `dantian`, `meridian` (172 huyệt đạo / 8 mạch), `jingjie` (Cảnh giới), `mounts` (thú cưỡi/ảo hóa/ngựa hoang), `equip-upgrade` (+15, khảm ngọc, tẩy luyện, thiên sinh, thăng cấp), `equip-sets`, `amulet`, `luckycard`.
- **Late-game (`42.96.16.138` + `kyucvlcm` + `29ee050459b0`):** `tran-phap` (8 trận pháp), `con-giap` (12 con giáp), `my-nhan` (Mỹ nhân), `than-khi` (Thần khí), `chien-hon` (Chiến hồn), `hon-hoan` (Hồn hoàn), `luc-long` (Lục long), `thien-phu` (Thiên phú), `van-bao` (Vạn bảo các), `yuanpan` (Bàn quay), `doi-phai` (Đổi phái), `flying-effects` (Hiệu ứng bay), `skill-illusion` (Ảo hóa chiêu thức).
- **Nội dung thế giới:** `tasks` (507 nhiệm vụ gốc + `quest-spawns`), `instances` (16 phó bản cô lập bằng khóa `place`), `activity` (BOSS thế giới, Thợ săn chuột, Sóc báu), `achievements` & `titles`, `welfare` (điểm danh, quà online, bế quan).
- **Xã hội & Kinh tế:** `depot` (Thủ khố), `trade`, `mail` (Phi Cáp Truyền Thư), `stall` (Bày bán), `guild` (Bang hội), `social` (Tổ đội, Hảo hữu), `wedding` (Kết hôn), `mentor` (Sư đồ), `feast` (Yến tiệc), `prestige` (Danh vọng), `ranking`, `voice`.
- **Liên server (Cross-Server Worker):** `arena` (Liên Đấu 3vs3), `huashan` (Hoa Sơn Luận Kiếm), `siege` (Tương Dương Tranh Bá Chiến).

## 4. Kiến trúc Client v2 (`apps/client`)
- **WebGL2 Batched Renderer:** Dynamic `Float32Array` quad batching, tối đa `16` texture units, `webglcontextlost`/`restored`, `dpr`/`pixelFit`, zoom, FPS cap (`0/60/30`), `ultraLiteAfk` (5 FPS + ẩn hiệu ứng/người chơi khác), Canvas 2D fallback & Procedural Isometric Fallback.
- **Web Workers:** `resenc.worker.ts` (giải mã `.vres` bằng khóa ECDH/HKDF + `DecompressionStream`) và `tse.worker.ts` (tách frame sprite + chuyển `ImageBitmap` transferable).
- **Lazy-Mounted UI:** Toàn bộ panel (`Nhân vật [C]`, `Hành lý [B]`, `Võ công [V]`, `Bản đồ [M]`, `Thiết lập [S]`, `Nguyên nhân tử trận`) chỉ mount DOM khi mở và unmount khi đóng → luôn `<500` DOM nodes.
