# Võ Lâm Chi Mộng (`VoLamChiMong`)

Monorepo **TypeScript** chuẩn production, ưu tiên **tối ưu hiệu năng** và **bảo mật đa lớp (Defense-in-Depth)**, hợp nhất những ưu điểm thực tế từ 3 nguồn đã khảo sát:

1. **`42.96.16.138/choi/`** (*Chi Mộng Hồi Ức*) — hệ tính năng late-game, PWA/Launcher, chuẩn `protoVersion: 3` + `dv=<dataVersion>`, kiểm tra phiên.
2. **`play.kyucvlcm.click`** (*Hồi Ức Chi Mộng* v2) — kiến trúc Client v2 (Vite + TypeScript + Custom WebGL2 batched renderer + Web Workers giải mã `.vres`/`.tse`/bitmap), nén `zstd`, đa kênh (`Kênh 1–4`), **Treo máy siêu nhẹ**, xóa mềm/khôi phục nhân vật.
3. **`zhaduchanhzz/Vo-lam-chi-mong-Offline`** (*mongchiton-runtime*) — chuẩn wire nhị phân 6-byte big-endian, VMAP collision, AOI 32×32, mẫu kiến trúc subsystem plugin, Admin hot-refresh và chạy local 1-lệnh.

---

## Chạy nhanh Local (Zero-Container, 1 lệnh)

Yêu cầu: **Node.js ≥ 22** (đã xác nhận `v26.15.1` trên máy local).

```powershell
# Windows (PowerShell)
cd d:\netMind\VoLamChiMong
.\run.ps1
```

Hoặc trên Linux/macOS:

```bash
./run.sh
```

Mở trình duyệt tại `http://127.0.0.1:3100/`. Ở chế độ local không cần MySQL/Redis: server tự dùng `MemoryJsonPortalStore` (ghi nguyên tử `.tmp → fsync → rename`) + 4 kênh logic + **Procedural WebGL2 Fallback** để chơi và kiểm thử ngay cả khi chưa nạp pack asset 1.2GB.

### Tuỳ chọn script
- `.\run.ps1 -Port 3200` — đổi cổng HTTP/WS.
- `.\run.ps1 -Test` — chạy `typecheck`, `build` và toàn bộ bộ test tự động.
- `.\run.ps1 -Podman` — chạy stack production-like bằng **Podman** (không cần Docker).

---

## Triển khai bằng Podman (Rootless OCI)

Hệ thống container của dự án được thiết kế **ưu tiên Podman** (`Containerfile.backend`, `Containerfile.client`, Fully-Qualified Image Names `docker.io/library/...`, port không cần quyền root `8080`/`8443`):

```powershell
# 1. Sao chép và điền secret trong .env (không commit .env)
Copy-Item .env.example .env

# 2. Khởi chạy stack gồm MySQL 8.4 + Redis 7 + Portal API + 2 Game Channels + Nginx
.\deploy\podman-up.ps1

# 3. Dừng stack
.\deploy\podman-down.ps1
```

---

## Nạp Asset pack ngoài Git (`@vlcm/asset-pipeline`)

Tài nguyên đồ họa lớn (`.vres`, scene, VMAP) và khóa ký **tuyệt đối không nằm trong Git**. Để nhập dữ liệu từ bản local `Vo-lam-chi-mong-Offline`:

```powershell
npm run assets:import -- --source "D:\path\to\Vo-lam-chi-mong-Offline\mongchiton-runtime" --out ".\assets-pack"
```

---

## Cấu trúc Monorepo

| Thư mục | Vai trò |
|---|---|
| `packages/protocol/` | Wire codec 6-byte big-endian, opcode C2S/S2C, `FrameBatcher` + dedup, strict length validator |
| `packages/security/` | `scrypt`, SHA-256 token, HMAC `v1.` ticket, ECDH P-256 + HKDF-SHA256, Ed25519 manifest, rate-limiter, `EconomyLedger` + locks, CAPTCHA PoW/Turnstile, AuditLogger |
| `packages/world-engine/` | `VmapGrid` (chặn cắt góc chéo), `AoiWorld` 32×32 (cô lập phó bản), `WalkGuard` (chống speedhack/wallhack có dung sai 350ms), `FixedTickScheduler` 50ms |
| `packages/asset-pipeline/` | Container `VRE1` (AES-256-GCM + gzip, không fallback trần), signed manifest Ed25519, CLI importer |
| `apps/portal-api/` | Auth API, nén `zstd`/`gzip`, 4 kênh/server, xóa mềm & khôi phục nhân vật, ECDH `/api/v2/data-key`, MySQL/Redis/JSON adapters |
| `apps/game-server/` | WS binary gateway + 8 subsystem Phase 1 (Scene, Movement, Chat, Combat, Monsters, InventoryEconomy, Auto, AdminApi) + `dev-all` |
| `apps/client/` | Client v2 (Vite + TS + Custom WebGL2 Batched Renderer + Web Workers `.vres`/`.tse` + Lazy-Mounted UI `<500` DOM nodes + PWA) |
| `deploy/` | Podman `compose.yaml`, `Containerfile.*`, `nginx/vlcm.conf`, MySQL migration, `podman-up/down.ps1` |
| `docs/` | Phân tích đối chiếu 3 nguồn, kiến trúc tổng thể, threat model bảo mật, đặc tả giao thức, roadmap |

## Lệnh phát triển

```powershell
npm run typecheck   # Kiểm tra TypeScript strict toàn monorepo
npm run build       # Build packages, backend apps và Vite client
npm test            # Chạy toàn bộ unit, security, anti-cheat, anti-dupe & E2E tests
```
