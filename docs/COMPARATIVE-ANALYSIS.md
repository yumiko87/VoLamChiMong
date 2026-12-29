# Phân tích Đối chiếu 3 Nguồn — Võ Lâm Chi Mộng

Tài liệu tổng hợp **bằng chứng thực tế** sau khi đăng nhập, vào game kiểm thử (chọn server/kênh, màn hình tạo nhân vật, di chuyển, mở toàn bộ bảng tính năng, đo DOM/Canvas/Workers, kiểm tra luồng mạng/WebSocket và tải asset) trên 2 bản live và đối chiếu trực tiếp với mã nguồn `zhaduchanhzz/Vo-lam-chi-mong-Offline`.

## 1. Bảng so sánh tổng thể 6 trục

| Trục phân tích | 1. `42.96.16.138/choi/` (*Chi Mộng Hồi Ức*) | 2. `play.kyucvlcm.click` (*Hồi Ức Chi Mộng* v2) | 3. `Vo-lam-chi-mong-Offline` (*mongchiton-runtime*) | Hướng hợp nhất **`VoLamChiMong`** |
|---|---|---|---|---|
| **Build & Stack Client** | HTML5 ES Modules build `7c1bebf98598` (250+ preloaded chunks, 272 `<link>`). Portal dùng Three.js r185 | **Vite + TypeScript** build `c4e0fb041d42` (2 bundle chính `engine` + `core`). Attribute `data-vl-ui="pc"`, `vl-crisp` | Mirror nguyên trạng build `7c1bebf98598` + `client-readable/` (316 file giải mã kiểm chứng AST) + `client-patches.cjs` | **Client v2 (Vite + TS)** tối thiểu bundle, tắt source map public, không kéo 250+ chunk rời |
| **Render Engine & DOM** | In-game `#game` 2D Canvas (`920×903`), minimap (`178×155`), **12.414 DOM nodes**, `1.951` `<button>` (`67` visible) | **Custom WebGL2 batched quad renderer** (`alpha:false`, `high-performance`, `<=16` texture units), `dpr`/`pixelFit`/zoom, FPS cap `0/60/30`, **Treo máy siêu nhẹ**, `~2.033` `<button>` (một số nút HUD dưới bị `[occluded]`) | Client gốc 2D/WebGL cũ, không có tùy chọn siêu nhẹ | **Custom WebGL2 Batched Renderer + Canvas 2D fallback** + **Lazy-Mounted UI (`<500` DOM nodes)**, chuẩn `z-index` không che nút HUD |
| **Web Workers & PWA** | Blob/ES module worker, có PWA manifest (`/game.webmanifest`), Launcher PC `.exe` & APK | Module Workers tách rõ: `tse.worker` (giải mã `.tse`) & `bitmap.worker` (decode ảnh) | Không thay đổi worker gốc (`res/tse.worker.js`) | ES-module Web Workers (`resenc.worker`, `tse.worker`) trả `ImageBitmap` zero-copy + PWA `manifest.webmanifest` |
| **Mạng, API & Đa kênh** | `/lapi/*` + `/api/*`, `/api/info` (`protoVersion: 3`, `dataVersion`), `wss://.../ws?dv=...`, 1 kênh, telemetry `/debug/client-{error,perf}` | `/api` & `/server/<id>/api`, `/server/1/api/login` nén **`zstd`**, **4 kênh/server** (1.000 người/kênh), WS 6-byte big-endian + **frame batching + opcode dedup** | Node.js CommonJS, cùng khung 6-byte big-endian + `validate()` chặt, hàng đợi tuần tự per-socket, token bucket `200/s`, backpressure `1 MiB` | Wire 6-byte big-endian tương thích ngược `7c1bebf98598`, **`zstd`/`gzip`**, **WS `FrameBatcher` + dedup**, `protoVersion: 3` + `dv`, **đa kênh (`Kênh 1–4`)** |
| **Assets & CDN** | Same-origin `/cdn/`, `.vdat` (`dataEnc:true`) + `.vres` (`VRE1`, SHA-256). **Lỗi thực tế:** HTTP `500`/`504` thường xuyên, tự fallback đường dẫn trần khi lỗi 500 | Tách riêng CDN (`cdn.kyucvlcm.click`), immutable `.vres` (`rese/1/<xx>/<hash>.vres`) + native `DecompressionStream(gzip/deflate)`, **0 lỗi 404/500 in-game** | ~47.800 file mirror (~680MB–1.2GB), 144 scene + 15 scene layer `29ee050459b0`, 67 VMAP, 507 nhiệm vụ gốc, 4.526 vật phẩm, `fetch-assets.cjs` | Tách Asset khỏi Git + CDN immutable + `VRE1` (AES-256-GCM + gzip, **cấm fallback trần**) + manifest ký **Ed25519** + CLI import local + **Procedural WebGL2 Fallback** |
| **Bảo mật & Vận hành** | HTTPS/WSS, `nosniff`, không source map, 429 backoff. **Yếu:** `/api/info` lộ cờ `gm`/`gmAll`/`gmTools` | HTTPS/WSS, `no-referrer`, `cache: no-store`, không source map, popup cảnh báo chống hack | `scrypt`, SHA-256 hashed Redis token, Admin CSRF/loopback. **Yếu:** HTTP thuần, `resources.json` trong git, `WALK_GUARD`/`MOVE_SPEED_GUARD` tắt mặc định, thiếu Economy Ledger & CAPTCHA | **Defense-in-Depth 7 lớp**: TLS 1.3/WSS/HSTS/CSP, Zero-Secrets-in-Git, ECDH P-256 + HKDF-SHA256 asset key, `WalkGuard` mặc định bật (dung sai 350ms), `EconomyLedger` + distributed locks, Redis rate-limit + pluggable CAPTCHA, Admin RBAC/Audit |

## 2. Ma trận tính năng Gameplay đối chiếu

| Hệ thống | `42.96.16.138` | `play.kyucvlcm.click` | `Vo-lam-chi-mong-Offline` | Phase trong `VoLamChiMong` |
|---|---|---|---|---|
| Đăng ký, Đăng nhập, Ticket `v1.` | ✅ | ✅ | ✅ | **Phase 1** |
| Đa kênh (`Kênh 1–4`), Xóa mềm & Khôi phục nhân vật | Xóa/khôi phục ✅, 1 kênh | ✅ (4 kênh + xóa/khôi phục) | Chưa có | **Phase 1** |
| Di chuyển, VMAP, Khinh công, Đả tọa | ✅ | ✅ | ✅ | **Phase 1** |
| Chat đa kênh, Chiến đấu, Kỹ năng môn phái | ✅ (kèm voice) | ✅ | ✅ | **Phase 1** |
| Quái AI, Rớt đồ, Liên trảm PVE (`S2380`), Hồi sinh AOI | ✅ | ✅ | ✅ | **Phase 1** |
| Túi đồ, Trang bị, Cửa hàng, Tiền tệ | ✅ | ✅ | ✅ | **Phase 1** |
| Tự đánh / Treo máy (`Auto`) + Treo máy siêu nhẹ | Treo máy ✅ | ✅ (cả siêu nhẹ) | Treo máy ✅ | **Phase 1** |
| Nguyên nhân tử trận (`DeathRecap`) | Không rõ | ✅ | Chưa có | **Phase 1** |
| Admin nội bộ hot-refresh + Audit Log | Ẩn | Ẩn | Hot-refresh ✅ | **Phase 1** |
| Công pháp (3 tab / 8 bí kíp), Binh khí, Đan Điền, Kinh mạch | ✅ | ✅ | ✅ | **Phase 2** |
| Thú cưỡi, Rèn trang bị (+15/ngọc/tẩy), Hộ phù, Yến tiệc | ✅ | ✅ | ✅ | **Phase 2** |
| 16 Phó bản, 507 Nhiệm vụ gốc, Thành tựu & Danh hiệu | ✅ | ✅ | ✅ | **Phase 2** |
| Giao dịch, Thư (Phi Cáp), Chợ/Bày bán, Bang hội, Tổ đội, Kết hôn | ✅ | ✅ | ✅ | **Phase 2** |
| Trận Pháp (8), 12 Con Giáp, Mỹ Nhân, Thần Khí, Kỳ ngộ giang hồ | ✅ | Một phần | Một phần `29ee050459b0` | **Phase 2–3** |
| Chiến hồn, Ảo hóa chiêu thức, Bàn đa tab, Trợ Chiến | Chiến hồn + Trợ chiến ✅ | ✅ đầy đủ | Chưa có `m-chien-hon` | **Phase 2–3** |
| Tương Dương Tranh Bá Chiến, Hoa Sơn & Liên Đấu 3vs3 liên server | ✅ | ✅ (liên server) | Local bot arena/HSLK | **Phase 3** |

## 3. Những điểm yếu chí mạng đã được loại bỏ trong `VoLamChiMong`
1. **Bão request 250+ chunk & 12.414 DOM nodes** (`42.96.16.138`) → thay bằng Vite bundle gọn + Lazy-Mount `<500` DOM nodes.
2. **CDN same-origin quá tải 500/504 & fallback đường dẫn trần** (`42.96.16.138`) → tách CDN immutable + cấm plaintext fallback khi lỗi `.vres`.
3. **Nút HUD bị che khuất `[occluded]`** (`play.kyucvlcm.click`) → quản lý lớp `z-index` thống nhất, không mount panel ẩn chồng lên HUD.
4. **Đơn tiến trình & giữ toàn bộ `db.roles` trong RAM** (`Vo-lam-chi-mong-Offline`) → tách Portal API + Channel Workers + Dirty-Role Delta persistence.
5. **Tắt chống gian lận di chuyển & thiếu Economy Ledger** (`Vo-lam-chi-mong-Offline`) → bật mặc định `WalkGuard` (có dung sai mạng chống giật ngược) + `EconomyLedger` bút toán kép.
6. **Lộ bí mật trong Git (`resources.json`), lộ cờ GM trên `/api/info`, HTTP thuần** → Zero-Secrets-in-Git, ECDH/HKDF per-session key, ẩn cờ GM, TLS 1.3/WSS/HSTS/CSP.
