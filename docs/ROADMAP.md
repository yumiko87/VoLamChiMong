# Lộ trình Phát triển — VoLamChiMong

## Phase 1 — Production Core Monorepo (Đợt hiện tại — v0.1.0)
- [x] Khảo sát thực tế cả 3 nguồn (`42.96.16.138`, `play.kyucvlcm.click`, `Vo-lam-chi-mong-Offline`)
- [x] Monorepo TypeScript (`npm workspaces`, strict mode) + tài liệu kiến trúc/bảo mật/giao thức
- [x] `@vlcm/protocol`, `@vlcm/security`, `@vlcm/world-engine`, `@vlcm/asset-pipeline`
- [x] `@vlcm/portal-api` (đa kênh, `zstd`, PoW CAPTCHA, soft-delete/restore, ECDH `/api/v2/data-key`)
- [x] `@vlcm/game-server` (WS binary gateway, `WalkGuard`, `EconomyLedger`, 8 subsystem Phase 1, `admin-api`, `dev-all`)
- [x] `@vlcm/client` (Client v2 WebGL2 batched + Web Workers + Procedural Isometric Fallback + Lazy HUD `<500` DOM + PWA)
- [x] Podman-first OCI deploy (`Containerfile.*`, `compose.yaml`, `nginx/vlcm.conf`, MySQL migration, `podman-up/down.ps1`)
- [x] Kiểm thử unit, security, anti-cheat, anti-dupe, E2E black-box & trình duyệt

## Phase 2 — Gameplay Expansion & Real Asset Pack
- [ ] Nạp toàn bộ 144 + 15 scene, 67 VMAP, 507 nhiệm vụ gốc, 4.526 vật phẩm qua `assets:import`
- [ ] Port các module lõi từ `Vo-lam-chi-mong-Offline`: `kungfu` (3 tab / 8 bí kíp), `weapon` (Ám khí/Cung/Ống tiêu), `dantian`, `meridian`, `jingjie`, `mounts`, `equip-upgrade` (+15/ngọc/tẩy luyện/thiên sinh)
- [ ] Hệ thống xã hội & kinh tế nâng cao: `trade`, `mail`, `stall`, `depot`, `guild`, `social`, `wedding`, `mentor`, `feast`, `achievements`, `titles`
- [ ] 16 phó bản cô lập theo khóa `place`, BOSS thế giới, welfare/bế quan
- [ ] Kiểm chứng song song tương thích 100% với client gốc `7c1bebf98598`
- [ ] Render sprite `.tse` / map tiles thật qua `resenc.worker` + `tse.worker` trên WebGL2

## Phase 3 — Late-Game Features, Cross-Server & Observability
- [ ] Hệ late-game: `tran-phap` (8 trận pháp), `con-giap` (12 con giáp), `my-nhan`, `than-khi`, `chien-hon`, `hon-hoan`, `luc-long`, `thien-phu`, `van-bao`, `yuanpan`, `doi-phai`, `skill-illusion` (ảo hóa chiêu thức)
- [ ] Cross-Server Worker: `arena` (Liên Đấu 3vs3), `huashan` (Hoa Sơn Luận Kiếm), `siege` (Tương Dương Tranh Bá Chiến)
- [ ] Desktop Launcher (Tauri / WebView2) & Android wrapper nhẹ hơn `.exe` cũ
- [ ] OpenTelemetry / Prometheus / Grafana metrics (`eventLoopP95Ms`, WS RTT, CCU/channel, EconomyLedger anomalies) & load test 2.000+ CCU
