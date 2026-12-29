# Mô hình Bảo mật (STRIDE & Defense-in-Depth) — VoLamChiMong

## 1. Bảy lớp phòng thủ (Defense-in-Depth)

1. **Perimeter & Transport:** TLS 1.3, HTTP/2, WSS, `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `client_max_body_size 64k`, Nginx `limit_req_zone`, tắt source map public (`*.map`).
2. **Auth & Anti-Bot:**
   - Mật khẩu băm bằng `crypto.scrypt` (`N=32768, r=8, p=1, keylen=64`) + salt 16 byte ngẫu nhiên, so sánh bằng `crypto.timingSafeEqual`.
   - Ticket `v1.<id>.<exp>.<hmac>` dùng **1 lần duy nhất**, lưu bản băm SHA-256 trong Redis/Memory, TTL 2 phút.
   - Pluggable CAPTCHA: `HmacPowCaptchaVerifier` (không phụ thuộc bên thứ ba, phù hợp self-hosted), `TurnstileCaptchaVerifier` (Cloudflare Turnstile), `DevNoopCaptchaVerifier` (**bị cấm khi `NODE_ENV=production`**).
   - Distributed sliding-window rate-limit (Redis Lua nguyên tử): đăng ký 5/giờ/IP, đăng nhập 10/15m per `(account+IP)` & 60/15m per IP → HTTP `429` kèm `Retry-After`.
3. **Asset & Key Protection:**
   - **Zero-Secrets-in-Git**: `.gitignore` chặn tuyệt đối `.env`, `secrets/`, `*.key`, `*.pem`, `resources.json`, `assets-pack/`.
   - **ECDH P-256 + HKDF-SHA256**: Trao đổi khóa tài nguyên động theo từng phiên xác thực qua `POST /api/v2/data-key`.
   - **Ed25519 Signed Manifest**: Phát hiện thay đổi dù chỉ 1 byte trên file manifest CDN.
   - **VRE1 AES-256-GCM + gzip**: Giải mã lỗi hoặc sai khóa sẽ ném `AssetIntegrityError` — **cấm tuyệt đối fallback về đường dẫn trần**.
4. **Binary Wire Guard:** Header 6 byte bắt buộc (`6 <= len <= 65535`), `validateInboundPacket` kiểm tra byte-length theo opcode (sai đóng mã `1002`), hàng đợi tuần tự per-socket (`<=64 msg` / `<=128 KiB` → `1008`), `TokenBucket` (`200/s`, burst `400` → `1008`), `MAX_BUFFERED_BYTES` `1 MiB` (`1013`).
5. **Server-Authoritative Gameplay & Anti-Cheat:**
   - `WalkGuard`: kiểm tra mọi bước đi qua `VmapGrid.canStep` (kể cả đi chéo cắt góc tường) + **ngân sách tốc độ di chuyển (Speed Budget)** kèm dung sai mạng `graceMs = 350ms` để **chặn speedhack/wallhack mà không gây giật ngược**.
   - Combat: server tính toàn bộ tầm đánh, cooldown, MP, sát thương, cờ `DEAD=4`, XP và drop.
   - Duplicate Login: socket mới chiếm quyền, socket cũ nhận `S114` Kick (ngừng auto-reconnect) và đóng `1008`.
6. **Atomic Economy & Anti-Dupe:**
   - `withOrderedLocks`: sắp xếp khóa tăng dần theo thứ tự từ điển trước khi khóa nhiều role (loại bỏ deadlock khi giao dịch chéo).
   - `EconomyLedger`: bút toán kép append-only (`txId`, `idempotencyKey`, `balanceBefore`, `balanceAfter`, `delta`), chặn số dư âm và chống gửi lặp request.
   - MySQL Optimistic Revision: `SELECT ... FOR UPDATE` ngăn hai worker ghi đè dữ liệu cũ.
7. **Operations & Audited Admin:**
   - `/admin-api/*` và `/healthz` chỉ truy cập từ loopback/VPN (cả app và Nginx cùng chặn).
   - Bắt buộc header `X-VLCM-Admin: 1` (chống CSRF), kiểm tra `Host` loopback (chống DNS rebinding), bearer token `>=32` ký tự, khóa IP 15 phút sau 10 lần sai.
   - `AuditLogger` tự động che (redact) `password`, `token`, `ticket`, `secret`, `authorization`, `key`.

## 2. Phân tích STRIDE tóm tắt

| Mối đe dọa | Kịch bản tấn công | Biện pháp giảm thiểu |
|---|---|---|
| **Spoofing** | Đánh cắp/replay ticket `v1.` hoặc giả mạo token | Single-use SHA-256 ticket, HMAC-SHA256, scrypt, session TTL, `S114` takeover |
| **Tampering** | Sửa gói nhị phân, sửa manifest CDN, speedhack/wallhack | `validateInboundPacket` (`1002`), Ed25519 manifest, AES-256-GCM `.vres`, `WalkGuard` |
| **Repudiation** | Giao dịch gian lận hoặc thao tác admin không truy vết | Append-only `economy_ledger` & redacted `audit_logs` |
| **Information Disclosure** | Lộ cờ GM (`/api/info`), lộ source map, lộ key tài nguyên | Ẩn cờ GM, `sourcemap: false`, Zero-Secrets-in-Git, ECDH/HKDF session key, redact log |
| **Denial of Service** | Flood HTTP/WS, slowloris, payload lớn | `maxPayload: 64KiB`, Nginx `limit_req_zone`, Redis rate-limit, TokenBucket, `1 MiB` backpressure, queue cap |
| **Elevation of Privilege** | Race condition dupe vàng/vật phẩm, CSRF vào `/admin-api` | Ordered `LockManager` + `EconomyLedger` + `idempotencyKey`, `X-VLCM-Admin: 1` + `>=32`-char RBAC token |
