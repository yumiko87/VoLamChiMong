# Changelog

All notable changes to **VoLamChiMong** are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.6.0] — 2026-12-29

### Fixed
- **Merchant NPC Shop Items Missing in Client UI (`inventory.cjs`, `docs/NPC-AUDIT.md`):**
  - Root cause in `chunk-ZA7VZY6M.js:89-96`: `ShopPanel.buildList()` filters `S246` items by `w.def(F.id)` and never calls `askDefs()`, so every publisher item (including **`30301 Linh Lộ`** for Quest `4061 Mua Thuốc`, `30101 Quy Đơn`, `20005 Đùi Gà Thơm Phức`, and skill books `52006..57001`) was silently hidden.
  - Added **`held(ws, goods)`** right before `send(ws, 246, ...)` in `inventory.cjs` `shop(ws, 266)` to preload `S240` definitions + `S1442` qualities.
  - Updated `shopCategory(d)` (`kind === 5` → `'book'`) and `goodsForMerchant(scene, npc)` so all 15 merchants sell exact, authentic items (`1030 Lưu Thủ Nghĩa` → `30301 Linh Lộ`, `1090 Giả Ý Bính` → `20005 Đùi Gà Thơm Phức`, `1650 Nhiễm Tư Vực` → 12 real publisher skill books `52006..57001`, `1739 Chủ Tiệm Tạp Hóa` → 22 publisher sundries/arrows, `1040 Tạ Đỉnh Thiên` → real sundries/arrows, `1647 Mã Lục` → mount gear/items, `1680 Ngự Sứ` → battle drugs & `721636 Lệnh Bài Hồi Sinh`).
- **`Kỳ ngộ giang hồ` Icons & Unclickable Buttons (`vlcm-kyngo.js`, `vlcm-kyngo.css`, `kyngo.cjs`):**
  - Fixed `Vàng khóa` bank icon (`ui.ico.money.lijin.png`), `Điểm danh` `"Quà hôm nay"` icon badges (`icon_2468.jpg` ×5 + `icon_2469.jpg` ×5), `Quà online` icons (`icon_2468/2469/3526/5479.jpg`), `Bí kíp mới` header icon (`icon_2918.jpg`), and `Ngoại hình` framed showcase (`ico2293/5305/6157.png` at native `65×65` crisp size).
  - Removed premature `disabled` attributes across action buttons in all 13 tabs (disabling only terminal/active states: `Hiện tại`, `Đã nhận`, `Đã kích hoạt`, `Đang dùng`, `Tối đa`) and added an unmistakable top `.kn-toast` notification banner inside `.kn-body`.

### Added
- **Private GitHub Repository (`yumiko87/VoLamChiMong`):** Granular `.gitignore` tracking full monorepo + `runtime/mongchiton-runtime/server/`, `docs/`, `deploy/` while excluding mirrored binary assets (`client/`, `client-readable/`, `resolved-data/`), `node_modules/`, and local runtime state JSONs.

### Verified Tests (`v0.6.0`)
- **TypeScript monorepo (`npm run build && npm test`):** **19/19 PASS** (Vite `830ms`).
- **Readable client AST (`npm run client:verify`):** **316/316 OK** (`189,967` strings, `0` failures).
- **Full runtime test suite (`runtime/mongchiton-runtime`):** **726/728 PASS, 0 FAIL** (`2` skipped POSIX `SIGTERM` on Windows; asserts `S240` carrying `30301 Linh Lộ` precedes `S246` on `1030`, `20005` on `1090`, and `52006` + `S240` on `1650`).

---

## [0.5.0] — 2026-12-29

### Added
- **Full 13-Tab Jade-Emerald `Kỳ ngộ giang hồ` (matching `42.96.16.138/choi/`):**
  - Rewrote `runtime/mongchiton-runtime/server/public/vlcm-kyngo.css` & `vlcm-kyngo.js` using `42.96.16.138`'s native jade-emerald VLCM theme and **52/52 verified local `/cdn/` assets** (`ui.panel.title.bg.png`, `ui.button.close.up.png`, `ui.char.xunzhang.bg.png`, `ui.char.zixiashengong.bg.png`, `res/ui/1.jpg`, `res/ui/6.jpg`, `xingxiang_*.png`, `ui.duanzaoroushen.long@8.png`, `sishenshou/3.png`, `ico_jpg/icon_*.jpg`, `ico_big/ico*.png`).
  - Expanded `server/src/vlcm-v2/kyngo.cjs` to support ALL **13 tabs** while preserving v0.4.0's 154-item/7-tab `Tiền Trang Chi Mộng`, Giftcodes, Đăng nhập, Năng động, & Tích Lũy Nhận Quà:
    1. `Tiền Trang Chi Mộng` (Ngân khố `Gửi`/`Rút` + **10-item `Đổi nguyên liệu bằng Vàng khóa`** + sub-view 154-item shop)
    2. `Ngoại hình` (`Long Lân` mount skin + `Chu Tiên Liêm` / `Cuồng Long Trảo` weapon skins via `S116`)
    3. `Đoạn Chiến Thương` (turn-based `Cổ Lôi` PvE, 3 matches/day, 3 `Thông Lam` milestones)
    4. `Điểm danh` (daily check-in + 4 monthly milestones `3/7/15/28` + sub-tabs `Mỗi ngày tích lũy` & `Tích Tiêu / Nạp Tích Luỹ`)
    5. `Quà online` (`15/30/60/120` phút + `Kiểm tra` auto-claim + Giftcodes, Đăng nhập, Năng động)
    6. `Bí kíp mới` (exchange `Mảnh Bí Kíp` + 4 permanent `Thuộc tính ẩn` sets)
    7. `Đổi môn phái` (sect switch w/ `Bùa Đổi Môn Phái`, `SECT_BODY` & skill remap + Lv60+ weapon conversion)
    8. `Hồn Hoàn` (Lv `0..100`, break gates w/ guard, 4 `Hồn Vực`, 6 `Hồn Cốt` slots)
    9. `Lục Long` (permanent `Lục Long` & `Kim Phụng Điêu` w/ `Ấn Linh Thú`)
    10. `Thiên Phú` (7-slot Taiji inlay, `Đoán mệnh`, `Đổi hệ`, `Túi Thiên Phú`, fuse 3→+1)
    11. `Vạn Bảo Các` (5 orb groups, max 10 `Giám Bảo Lệnh`, instant roll paying `wallet.locked`)
    12. `Thú cưỡi Thần` (legend evolution w/ `Long Thú Cân` / `Long Lân Đơn`)
    13. `Thu mua đồ Thần` (buyback unequipped `Hổ Dực`, `Long Ngâm`, `Thần Long Phù`, `Hiên Viên` for `200.000 Vàng`)
- **Real Combat Stats (`server/src/gameplay/item-buffs.cjs`):** Added & exported `kyngoBonuses(role)` folded into `modify(role, s, now)` (Hồn Hoàn level + Hồn Vực + Hồn Cốt, Lục Long + Kim Phụng Điêu, Thiên Phú inlaid runes, Bí kíp ẩn sets).
- **Merchant NPC Audit (`docs/NPC-AUDIT.md`):** Cataloged all 15 merchant NPCs + 17 captured function NPCs.

### Changed
- **Top-Bar Icon Placement (`vlcm-v2-overlay.js` + `vlcm-kyngo.css`):** Restored `.ev-nap` (**`Nạp`**) completely back to its original icon and behavior (clean neutralized modal, 0 external URLs), and moved the exact `42.96.16.138` bronze-gold **`Kỳ` / `Kỳ ngộ`** medallion into the visible **`.ev-tai-launcher`** (`Tải Launcher`) slot right beside `Nạp`.
- **Supplemental Item Icons (`server/data/v2-mall-extras.json`):** Updated `910065..910071` icons to `2940, 4847, 5394, 4779, 2373, 16742, 21012` and added `910076` (`Mảnh Bí Kíp`, icon `2918`).
- **Look Broadcast (`server/src/gameplay/appearance.cjs`, `app.cjs`):** Added `role.kyngo.weaponSkin` support (`S116` look kind `1`) and passed `world`/`send` into `createKyNgo`.

### Fixed
- **ALL 15 Merchant NPCs Across Scenes `20001`, `20002`, `20030` (`inventory.cjs`, `tasks.cjs`):**
  - Exported `merchantInfo(npc)` & `goodsForMerchant(scene, npc)` covering all 15 merchants (incl. `1090 Tiểu Nhị`, `1638 Vũ Khí`, `1650 Bí Kíp`, `1680 Thành Chiến`, `1739 Chủ Tiệm Tạp Hóa`).
  - Removed `type === 3` gate in `merchant()` (fixes `1090` & `1680`).
  - Fixed `tasks.cjs` `C300` so merchant NPCs always include `shopType > 0` and `{ id: 2, name: 'Giao dịch', kind: 1 }` even when active/available quests exist (e.g. `1010 Khúc Liên Thành`).
  - Split `medicine` vs `sundries` and added copper-priced fallback catalogs (`sundries`, `mount`, `book`, `war`; skipped only when `VLCM_V2_SHOPS=0` in baseline `publisher.test.cjs`).
  - Fixed `C267` buy to price from `goods.find(g => g.id === itemId).buyPrice`.

### Verified Tests (`v0.5.0`)
- **TypeScript monorepo (`npm run build && npm test`):** **19/19 PASS** (Vite `389ms`).
- **Readable client AST (`npm run client:verify`):** **316/316 OK** (`189,967` strings, `0` failures).
- **Full runtime test suite (`runtime/mongchiton-runtime`):** **726/728 PASS, 0 FAIL** (`2` skipped POSIX `SIGTERM` on Windows; includes `vlcm-v2-enhancements.test.cjs` 8/8 & `publisher.test.cjs` 7/7).
- **Live HTTP Asset & API Check (`http://localhost:3199/`):** **56/56 URLs returned `200 OK`** (`0` 404s across `/choi/`, `/vlcm-v2-overlay.js`, `/vlcm-kyngo.{js,css}`, and all 52 unique `/cdn/` assets); portal `hao2026` / `2026@hao` registered & logged in, `HaoDaoHoa` (`100001`, Đào Hoa) seeded with `Hồn Hoàn Lv1` + `Lục Long` (`bonuses: {"atk":122,"def":2,"hp":20,"crit":61,"dodge":1}`).
- **Note on Interactive Browser Check:** Automated browser subagent cannot type into `type="password"` fields due to its sandbox policy; `http://localhost:3199/` is kept running for direct user inspection (`hao2026` / `2026@hao`).

---

## [0.4.0] — 2026-12-29

### Added
- **Unified `Kỳ Ngộ Giang Hồ` Hub (replaces in-game `Nạp` & `Tải Launcher`):**
  - Backend: `runtime/mongchiton-runtime/server/src/vlcm-v2/kyngo.cjs` (`/api/kyngo/state`, `/api/kyngo/tientrang/buy`, `/api/kyngo/bank`, `/api/kyngo/gift/{code,online,login,active}`, `/api/kyngo/cumulative/{sign-check,sign-claim,claim}`), serialized via `EconomyLedger`, logged via `AuditLog`, with live WS refresh.
  - Frontend: `server/public/vlcm-kyngo.js` & `server/public/vlcm-kyngo.css` injected into `/choi/index.html` alongside `vlcm-v2-overlay.js`. Hides `.ev-tai-launcher` and transforms `.ev-nap` into the golden **`Kỳ Ngộ`** emblem (matching `42.96.16.138`).
- **Tiền Trang Chi Mộng (`server/data/tientrang-catalog.json`):**
  - Exact **154 items across 7 tabs** (`Vàng` 27, `Trận Pháp` 23, `Thú Cưỡi` 12, `Nguyên Liệu` 28, `Sự Kiện` 22, `Thông Dụng` 31, `Ẩn-Cao` 11) + keyword search `Tìm` + dual-currency deduction (`Vé Vàng` first → bound, then `Vàng`) + `S.L: 1` limit on the 6 unique `Sự Kiện` items + **Ngân Khố** (Gửi / Rút `Vàng` & `Vé Vàng`).
  - **100%** of `iconBig` PNGs verified locally in `res/data/ico_big/` (0 404s under `OFFLINE=1`).
- **Cumulative Gifts (`Tích Lũy Nhận Quà` — `server/src/gameplay/cumulative-gifts.cjs`):**
  - Full native WS implementation: `C2642 → S2643/S2644` (**Nạp tích luỹ** 4 parts), `C2645 → S2646/S2647` (**Tích tiêu** `Tiêu ngày` & `Tiêu tuần`), `C1242` (**Claim** 12 B), pushed during `C2` SceneReady (keeping `protocol.test.cjs` intact).
  - Syncs spending automatically across both `C841` (Cửa Hàng) and `/api/kyngo/tientrang/buy` (Tiền Trang).
  - **Mỗi ngày tích lũy** inside `Kỳ Ngộ` reproduces all 5 exact milestones (`1, 3, 7, 14, 24 ngày`) from `play.kyucvlcm.click`.
- **Expanded Cửa Hàng (`server/data/v2-mall-extras.json`) & Real Item Effects (`server/src/gameplay/item-effects-v2.cjs`):**
  - Added **76** supplemental item definitions (into `defs`/`defById`, served lazily without enlarging login `S240`) and **44** Mall rows across tabs `1` (`Thông dụng`: `Thông Cam`, `Chùy thường..tím`, `Bang Chủ Lệnh`, `Búa/Đá khai quang`, `Đá Linh Hóa`, `Long Nha/Long Ngâm/Hổ Dực Thạch`, `Đá TT`), `4` (`Hoạt động`: `Hạt Đơn..Nhung Hươu`, `Giám Bảo Lệnh`, `Tàng Kinh Mật Lệnh`, `Hổ Phách-Tý/Sửu`, `Bùa Hồi Sinh`), and `5` (`Vàng khóa`: 10 Kỳ Ngộ nguyên liệu from `42.96.16.138`).
  - Added real `C260` usage effects for `Đĩnh Sắt` (`+880.000` đồng), `Chân Khí Đơn-Sử Thi` (`+20.000` chân khí), `Võ Công Đơn`, `Đào Thực Tinh Túy` (`+5` tiềm năng), `Bó Hoa Hồng` (`60` Hoa Hồng Đỏ), `Túi Đá Quý Loại 5/6`, `Túi Phúc`, `Thông Lam/Lục/Tím/Vàng/Cam` (Tầm Bảo), `Lệnh Ân Sư`, `Tẩy Tủy Đơn`, `Bùa Mở Quầy`, `Túi Càn Khôn`, `Chùy thường..Vàng`, `Hạt Đơn..Nhung Hươu`, `Hổ Phách-Tý..Hợi`, `Cổ Thụ Phách (Siêu)`, `Thẻ Thuộc Tính`, `Bùa May Mắn`, `Búp Bê Chân Khí`, `Thẻ Sắc Danh`, plus `Kinh Nghiệm Đơn x5` (`1216`) & passive `role.v2Bonuses` in `item-buffs.cjs`.
- **Added Giftcodes (`server/data/giftcodes.json`):** `VLCM1` & `VLCMDONG` alongside existing codes (`MONGCHITON`, `TANTHU2026`, `PHUCLOI`, `VIPTHANG`).

### Fixed
- **Post-E2E Polish:** Fixed `ico4003.png` 404 on `Nạp Tích Luỹ — Dài hạn` (`cumulative-gifts.cjs` & `kyngo.cjs` now map `4003 → 4036`, verified on disk) and cleared `.ev-nap` background sprite/text behind the `Kỳ Ngộ` top-bar emblem (`vlcm-kyngo.css` & `vlcm-v2-overlay.js`).
- **Original Mall Baseline Preserved:** `original-mall.test.cjs` sets `VLCM_V2_MALL=0` to verify byte-for-byte unmodified `resolved-data/original-mall.json`.

### Verified Tests (`v0.4.0`)
- **TypeScript monorepo (`npm run build && npm test`):** **19/19 PASS** (Vite `326ms`).
- **Readable client AST (`npm run client:verify`):** **316/316 OK** (`189,967` strings, `0` failures).
- **Full runtime test suite (`runtime/mongchiton-runtime`):** **725/727 PASS** (`2` skipped POSIX `SIGTERM` on Windows; `0` fail after setting `VLCM_V2_MALL=0` in `original-mall.test.cjs`).
- **Live Browser E2E (`http://localhost:3199/` with `hao2026` / `2026@hao`):**
  - `Tải Launcher` hidden; **`Kỳ Ngộ`** replaces `Nạp`; native **`Tích tiêu`** & **`Nạp tích luỹ`** open with `0` JS/parser errors.
  - **Tiền Trang Chi Mộng:** all **7 tabs / 154 items**, **0 broken icons**, search works, **`VLCM1`** grants `Vàng 51.000 / Vé Vàng 5.000 / Đồng 5.010.000 / LV:38` (replay blocked), **`Hổ Dực` `S.L:1/1 → 0/1`**, **Ngân Khố** deposit `1000` / withdraw `400` = `600`.
  - **Tích Lũy Nhận Quà:** check-in `1 lần` + claim `Mốc 1 ngày` + claim `Tiêu ngày Mốc 500 Vàng` (`Mộng Huyễn Đơn ×10`).
  - **Cửa Hàng (`O`) & Bag (`B`):** verified expanded `Thông dụng` (65), `Hoạt động` (21), `TPoint khoá` (27); used **`Đĩnh Sắt`** (`Đồng` `5.010.000 → 5.890.000`) & **`Chân Khí Đơn-Sử Thi`** (`+20.000 Chân Khí`).
  - **0 external network requests**. (Fixed post-E2E: `ico4003.png` 404 & `.ev-nap` background text.)

---

## [0.3.0] — 2026-12-29

### Added
- **Feature Audit (`docs/FEATURE-AUDIT.md`):** Cataloged all **101** `m-*.js` client UI modules, **70** `server/src/gameplay/*.cjs` server modules, and **63** literal C2S opcodes into Fully Wired, Newly Wired (Group A), and Stubbed (`S112` `"Tính năng đang được phát triển"`).
- **Group A Missing Server Handlers:**
  - `C2700` → `S2705` **Đua Top** (`ranking.cjs`, boards 1–4: Lực chiến, Cấp, Thành tựu, Cảnh giới; excludes soft-deleted roles).
  - `C1163`, `C1164`, `C1165` **Hồng Bao tiệc cưới** (`feast.cjs`: gửi lì xì, ăn tiệc theo bàn, nhận toàn bộ hồng bao chưa claim qua `reward(r, 0, total)`).
  - `C709` → `S724` **Ghép Đá Quý** 3→1 (`equip-upgrade.cjs`, hỗ trợ ghép 1 lần hoặc ghép tất cả).
  - `C713` → `S722` **Hợp Thành** (`equip-upgrade.cjs`, trả framing chuẩn `op = 5` kèm thông báo `"Tính năng đang được phát triển (Hợp thành)."`).
  - Updated `codec.cjs` `rankSizes` (`2700: 3`) and dynamic `sizes` exports in `feast.cjs` & `equip-upgrade.cjs`.
- **Group B Clean Stub Fallback (`app.cjs`):** Unimplemented literal opcodes `[630, 746, 808, 1003, 1100, 1108–1119, 1192, 1242, 2642, 2645, 2771]` reply with `S112` `"Tính năng đang được phát triển"` instead of silently dropping or disconnecting.
- **v0.3.0 Regression Tests (`server/tests/vlcm-v2-enhancements.test.cjs`):** Added live HTTP/WS + unit tests covering `party 1..4` gender/body mapping, legacy Đào Hoa WS Hello migration, zero 3rd-party URLs (both `CLIENT_READABLE=0` & `1`, including decoded obfuscated string tables), same-tab S1 launch, `gzip`/`zstd` + `immutable` headers + `304`, Group A opcodes, Group B notice, and quest `4010 → 4020`.

### Changed & Optimized
- **Load Speed (`/choi/`):**
  - Added RAM-cached `gzip` (level 6) + `zstd` pre-compression inside `textResponse()` (`96 MB` cap) and `sendEncoded()` honoring `Accept-Encoding` + `Vary: Accept-Encoding` in `server/src/app.cjs`.
  - Added `Cache-Control: public, max-age=31536000, immutable` on content-hashed JS chunks (`v/7c1bebf98598/src/(chunk|m)-*.js`) while retaining `ETag`/`304 If-None-Match`.
  - Switched `run.ps1` / `run.sh` default to `CLIENT_READABLE=0` (added `-Readable` / `--readable` switch for debug).
- **Compact `v2` Overlay Pill (`server/public/vlcm-v2-overlay.js`):** Starts collapsed at `top:2px` (`23×15px` button), zero overlap with `Tải Launcher`/`Nạp` icons at `1280×800`.

### Fixed
- **Same-Tab S1 Launch (Item 1):** Patched `portal-main.js` at serve-time (`client-patches.cjs`, both `readable` & `original` variants) to replace `window.open("", "_blank")` with direct same-tab `location.replace(aq)`.
- **Sect Gender & Base Body Mapping (Item 3):**
  - `createRole` in `server/src/app.cjs` now maps `SECT_BODY = { 1: 152, 2: 148, 3: 150, 4: 156 }` and enforces `sex = 1` (female) for female-only sects `3` (**Cổ Mộ**) and `4` (**Đào Hoa**).
  - WS Hello (`id === 1`) auto-migrates legacy saved `party 3/4` roles with `body === 158/1/0` to `sex = 1, body = SECT_BODY[r.party]`.
  - `ranking.cjs` `S1780` (inspect gear) now emits `r.sex || 0` instead of hardcoded `0`.
- **3rd-Party Links & Tracking Removed (Item 4):**
  - `stripThirdPartyHtml()` in `enhancements.cjs` strips `googletagmanager.com/gtm.js`, `gtag(...)`, and GTM click-wrapper scripts from `/`, `/choi/`, and `/auto/` at serve-time, and injects `window.__vlcmDevNotice` golden toast.
  - Neutralized `pay.tpl.vn`, `ctv.tepaylink.vn` (`chunk-PDHAXXNK.js` + `m-nap-USJ6CZZV.js`), `VLCM-Launcher.exe`, `151.158.65.42` (`chunk-VX66INII.js`), and `Discord` (`portal-main.js`) in both `readable` & `original` variants using `encodeLiteral(...)`. All buttons stay visible and display `"Tính năng đang được phát triển"`.
  - Preserved `client/` and `client-readable/` byte-for-byte untouched (`client:verify` **316/316 OK**).
- **Quest Investigation (Item 5):** Confirmed `tasks.cjs` + `tasks.json` (`541` quests) works end-to-end (`main.js:10636` handles `4010 Tỉnh Mộng`'s missing `type: 1` accept dialog cleanly via `showPage([], 0, accept)`). Preserved `tasks.json` and `tasks.cjs` `writeInfo` verbatim so `tasks.test.cjs` stays 100% intact.

### Verified Tests (`v0.3.0`)
- **TypeScript monorepo (`npm run build && npm test`):** **19/19 PASS** (Vite `286ms`, `0` errors).
- **Readable client AST (`npm run client:verify`):** **316/316 OK** (`189,967` strings, `0` failures).
- **Full runtime test suite (`runtime/mongchiton-runtime`):** **724/726 PASS** (2 POSIX `SIGTERM` skips on Windows; 0 failures after updating `feature-unlocks.test.cjs` for v0.3.0 patches and `vlcm-v2-enhancements.test.cjs` `S2705` offset; `solo-network.test.cjs` passed 1/1 in isolation after parallel CPU contention).
- **Live Browser E2E (`http://localhost:3199/` with `hao2026` / `2026@hao`, `CLIENT_READABLE=0`):**
  - Registered & logged in as `hao2026` (`200 OK`). **0 external network requests** across Portal & `/choi/`.
  - Clicked `Vào S1` → navigated in the **same tab** (`pagesCount = 1`). JS chunks served with `content-encoding: zstd` and `cache-control: public, max-age=31536000, immutable`. Direct `/choi/` reload: `DOMContentLoaded = 156 ms`, `load = 2677 ms` (cold full-SWF launch to channel select: `~25 s`).
  - Created **Đào Hoa** character `HaoDaoHoa` (`party: 4, head: 30, sex: 1, body: 156`): verified **female portrait & female pink-white sprite** in-game, NPC calls player `"Cô nương"`.
  - Clicked `Tải Launcher` & `Nạp` → buttons visible, **1 tab**, toast `"Tính năng đang được phát triển"`.
  - Completed quest **`4010 Tỉnh Mộng`** with `Khúc Linh Lung` (`+50 EXP`), verified **`4020 Bước Vào Giang Hồ`** unlocked immediately in tracker.
  - Opened `Xếp hạng` (`Hạng`: `1. Vô Danh Lão Nhân Lv 60`, `2. HaoDaoHoa Lv 1`, `3. Lâm Phong Lv 1`) and core panels (`Nhân vật`, `Túi đồ`, `Võ công`, `Bản đồ`).
- **Known minor notes:** 2 absent optional assets logged 404 under `OFFLINE=1` (`web-bg-mobile.avif`, `ico2145.png`), `POST /debug/client-perf` aborted; when an NPC is targeted, the native top-center target frame overlaps the collapsed `v2` pill until deselected.

---

## [0.2.0] — 2026-12-29

### Added
- **Integrated Real Graphical VLCM Runtime (`runtime/mongchiton-runtime/`, gitignored):** Cloned `zhaduchanhzz/Vo-lam-chi-mong-Offline` (`60,858` files: real H5 client `7c1bebf98598`, AST-verified `client-readable/` 316 JS chunks, ~47,800 offline assets, 144+15 scenes, 67 VMAPs, 507 publisher quests, 4,526 items, 70 gameplay subsystems, `/admin/` live hot-refresh panel).
- **Live-Server v2 Enhancements (`runtime/mongchiton-runtime/server/src/vlcm-v2/enhancements.cjs`):**
  - Safe `GET /api/info` auto-reading exact `dataVersion` (`bc7d1560ae133a5c`) from `boot.json` `.vdat` while **omitting GM flags** (fixing `42.96.16.138` leak AND preventing client reload loop).
  - Multi-channel directory (`GET /api/channels`, `Kênh 1–4`, 1,000 cap/channel, live online counters) matching `play.kyucvlcm.click`.
  - Character soft-delete & restore (`POST /api/role/delete`, `/api/role/deleted`, `/api/role/restore`; filters `deletedAt` out of `/api/role/list`, `/api/login`, `/lapi/servers`, and WS Hello).
  - Native Node `zstd`/`gzip` HTTP JSON compression + security headers (`nosniff`, `no-referrer`, `SAMEORIGIN`, `no-store` on API, `immutable` cache on `/cdn/rese/` & `/cdn/art/`).
  - Per-role ordered-lock append-only `EconomyLedger` + secret-redacting `AuditLog` exposed read-only at loopback/CSRF-guarded `GET /admin-api/ledger` and `GET /admin-api/audit`.
  - Pluggable HMAC Proof-of-Work CAPTCHA (`GET /api/captcha/challenge`, active when `CAPTCHA_PROVIDER=pow`).
  - `DeathRecap` ("Nguyên nhân tử trận") recorded on `role.lastDeathRecap`, pushed via `S112` on real kills, and queryable at `POST /api/role/death-recap`.
  - Non-destructive serve-time **VLCM v2 Overlay Pill** (`server/public/vlcm-v2-overlay.js`) + PWA `manifest.webmanifest` injected into `/choi/index.html` with recomputed strong ETag (`304 If-None-Match` preserved): **`Siêu nhẹ: 5 FPS`** (`requestAnimationFrame` throttle), FPS cap (`Max / 60 / 30`), live FPS readout, and quick channel switcher (`Kênh 1–4`) with passive same-origin `/api/login` token capture.
- **New Test Suite:** `runtime/mongchiton-runtime/server/tests/vlcm-v2-enhancements.test.cjs` (4/4 tests covering PoW replay protection, concurrent `EconomyLedger` deduplication, live HTTP server v2 routes, overlay injection, and `DeathRecap`).
- **Unified Launcher (`run.ps1` / `run.sh`):** Defaults to launching the real graphical VLCM game (`OFFLINE=1`, `ADMIN_LOCAL=1`, isolated `local-data/vlcm-state.json`); supports `-V2Lite` (TypeScript procedural Client v2), `-Test` (runs **both** monorepo and runtime suites), and `-Podman`.

### Fixed
- **`apps/client` narrow-viewport HUD overlap:** Added `@media (max-width: 760px)` layout rules in `apps/client/src/ui/styles.css` so `.hud-top-right` stacks cleanly beneath `.hud-top-left` on mobile widths (fixing overlap reported on `542px` screenshot).
- **`/api/info` `dataVersion` mismatch loop:** Dynamically reads `boot.json` (`2780df8cf61327e1638e077c.vdat` → `bc7d1560ae133a5c`) instead of a `-v2` suffixed string that caused `chunk-QZICKGDA.js` to auto-reload `/choi/`.
- **`death.cjs` & `readable-client.test.cjs` compatibility:** `DeathRecap` `S112` notice fires only when `killer.name` is present; `/choi/index.html` retains strong SHA-1 ETag after overlay injection.

### Verified Tests (`v0.2.0`)
- **TypeScript monorepo (`npm run build && npm test`):** **19/19 PASS** (`0` fail, `273ms` Vite build).
- **Readable client AST verification (`npm run client:verify`):** **316/316 OK** (`189,967` strings, `0` failures).
- **Full graphical runtime test suite (`runtime/mongchiton-runtime`):** **722/722 PASS** (2 skipped POSIX `SIGTERM` on Windows) — includes all upstream gameplay tests + `vlcm-v2-enhancements.test.cjs` (4/4 PASS), `death.test.cjs` (5/5 PASS), and `readable-client.test.cjs` (8/8 PASS).
- **Real-Graphics Browser E2E (`http://localhost:3199/`):** **14/14 PASS** — `/dang-ky/`, login, `S1 · Local`, `KiếmVươngE2E` (`Đào Hoa`), real `Chung Nam Sơn 2` graphics (`FPS 68 · Ping 1 ms`), movement (`85:92 → 29:94`), `Đả tọa`, chat (`Xin chào VLCM!`), `[0] Tỉnh Mộng` quest tracker, `v2` overlay (`Siêu nhẹ: 5 FPS`, `Kênh 1 → Kênh 2` HTTP 200), all 7 panels (`C/B/V/N/M/O/K`), and `/admin/` live hot-refresh (`LV:200`, VIP titles, `Đan điền`, `Công pháp`: `Dịch Cân Kinh 12` / `Độc Cô Cửu Kiếm 9` / `Giáng Long Thập Bát Chưởng 18`, `Binh khí`: `Khổng Tước Linh 28/28` / `Hậu Nghệ Thần Cung 8/8`).
- **Minor non-blocking notes:** 2 absent optional CDN files (`web-bg-mobile.avif` on `/`, 1 `AvatarStore` `.vres`) logged 404 under `OFFLINE=1` with zero gameplay impact; `v2` pill slightly grazes top ~10px of `Tải Launcher`/`Nạp` icons (still clickable and collapsible via `v2` button).

---

## [0.1.0] — 2026-12-29

### Added
- **Monorepo TypeScript (`d:\netMind\VoLamChiMong`)** using npm workspaces (`strict: true`, `noUncheckedIndexedAccess: true`, `NodeNext`, project references).
- **Documentation suite (`docs/`)**:
  - `COMPARATIVE-ANALYSIS.md`: live empirical comparison of `42.96.16.138/choi/`, `play.kyucvlcm.click`, and `zhaduchanhzz/Vo-lam-chi-mong-Offline`.
  - `ARCHITECTURE.md`: multi-channel production topology, dual-mode runtime, and blueprint for 70+ Phase 2/3 subsystems.
  - `SECURITY-MODEL.md`: STRIDE threat model, 7-layer Defense-in-Depth architecture, anti-cheat tolerances, and anti-dupe invariants.
  - `PROTOCOL.md`: 6-byte big-endian binary wire specification, C2S/S2C opcode map, `7c1bebf98598` compatibility, and v2 extensions.
  - `ROADMAP.md`: phased delivery plan (Phase 1 Core → Phase 2 Gameplay Expansion → Phase 3 Cross-Server & Ops).
- **`@vlcm/protocol`**: 6-byte big-endian `PacketWriter`/`PacketReader`, `encodeFrame`/`decodeFrames` multi-frame parser, `FrameBatcher` with in-flight opcode deduplication, strict `validateInboundPacket`, shared types, and `KickReason` constants.
- **`@vlcm/security`**: `scrypt` (`N=32768, r=8, p=1`) + `timingSafeEqual`, opaque tokens & SHA-256 hashing, HMAC-SHA256 single-use `v1.` tickets, ECDH P-256 + HKDF-SHA256 session asset key exchange, Ed25519 manifest signing, sliding-window rate limiter (Memory + Redis Lua), WebSocket `TokenBucket`, deadlock-free ordered `LockManager` + double-entry `EconomyLedger`, pluggable CAPTCHA (`DevNoop`, `HmacPow`, `Turnstile`), and secret-redacting `AuditLogger`.
- **`@vlcm/world-engine`**: binary `VMAP` v1 parser/serializer with diagonal-corner-blocking `canStep`, `AoiWorld` 32×32 grid (5×5 radius, instance isolation by `place ?? scene`), server-authoritative `WalkGuard` (wall route clipping + movement speed budget with `350ms` latency grace), and `FixedTickScheduler` (`50ms`, `eventLoopP95Ms`, graceful drain).
- **`@vlcm/asset-pipeline`**: `VRE1` AES-256-GCM + gzip container with HMAC-SHA256 content-addressed paths (no plaintext fallback), Ed25519 signed manifests, and CLI importer for external local packs.
- **`@vlcm/portal-api`**: multi-server / 4-channel Portal & Auth HTTP API, `zstd`/`gzip` response compression, security headers (`nosniff`, `no-referrer`, `DENY`, CSP, `no-store`), `/api/info` without GM flag leaks, register/login/logout/forget/servers/ticket/resolve, `/server/:id/api/login`, role create/soft-delete/restore (4 sects selectable, 6-sect enum, 4 slots), `/api/v2/data-key` ECDH endpoint, atomic JSON fallback + MySQL 8 + Redis 7 adapters.
- **`@vlcm/game-server`**: binary WebSocket gateway (`/ws`, `/server/:id/ws?dv=...`), sequential per-socket queue (`64 msgs / 128 KiB`), token bucket, `1 MiB` backpressure, `S114` duplicate-login takeover, dirty-role delta checkpointing, `SubsystemRegistry`, and 8 Phase 1 subsystems (`scene`, `movement`, `chat`, `combat` with `S109` DEAD flag & `S118` DeathRecap, `monsters` AI + `S2380` PVE combo + 5s AOI respawn, `inventory-economy` via `EconomyLedger`, `auto`, loopback-only RBAC/CSRF/audited `admin-api`), plus unified `dev-all` local launcher.
- **`@vlcm/client` (Client v2)**: Vite + TypeScript client with custom WebGL2 batched quad renderer (Canvas 2D fallback), procedural isometric fallback renderer, FPS cap (`0/60/30`), sharpness (`dpr`/`pixelFit`), zoom, `ultraLiteAfk` (`Treo máy siêu nhẹ`), Web Workers (`resenc.worker`, `tse.worker`), WebCrypto ECDH key exchange, binary WS `FrameBatcher` + dedup, lazy-mounted modular HUD (`<500` DOM nodes, zero occluded buttons), hotkeys (`C/B/V/M/S/X/W/Z/Escape`), and PWA `manifest.webmanifest`.

### Security
- Zero secrets committed to Git (`.gitignore` blocks `.env`, `secrets/`, `*.key`, `*.pem`, `resources.json`, `assets-pack/`, `local-data/`).
- Production config validator fails fast if `TICKET_HMAC_SECRET < 32` chars, `OPEN_LOGIN=1`, or `CAPTCHA_PROVIDER=noop`.
- Removed GM flag leaks from `GET /api/info` (unlike `42.96.16.138`).
- Eliminated plaintext fallback on `.vres` decryption/integrity errors (unlike `42.96.16.138`).
- Enforced server-authoritative `WalkGuard` (VMAP + speed budget + latency grace) by default (unlike `Vo-lam-chi-mong-Offline`).
- Enforced ordered distributed locks + append-only double-entry `EconomyLedger` with `idempotencyKey` to eliminate currency/item duplication races.
- Disabled public source maps in Vite production build (`build.sourcemap: false`).
- Isolated `/admin-api` and `/healthz` to loopback/internal access with `X-VLCM-Admin: 1` CSRF guard, Host DNS-rebind protection, `>=32`-char bearer token, IP lockout on repeated auth failures, and structured audit logging.

### Performance
- Batched WebGL2 quad sprite renderer (`<=16` texture units) with `webglcontextlost`/`restored` handling.
- Offloaded `.vres` decryption/decompression and `.tse`/bitmap decoding to ES-module Web Workers with zero-copy `ImageBitmap` transfers.
- Lazy-mounted UI panels keep active DOM count under `500` nodes (>95% reduction compared to `42.96.16.138`'s `12,414` nodes).
- `zstd` API response compression (with `gzip` fallback) and WebSocket outgoing `FrameBatcher` + opcode deduplication.
- Dirty-role delta persistence avoids full in-memory DB serialization on every checkpoint.
- `ultraLiteAfk` mode drops client rendering to 5 FPS and hides VFX/other players during AFK training.

### Infrastructure (Podman)
- Tailored for **Podman-only** rootless local environments (no Docker daemon dependency).
- Added multi-stage OCI `deploy/Containerfile.backend` (`docker.io/library/node:22-alpine`, non-root `USER node`) and `deploy/Containerfile.client` (`docker.io/library/nginx:1.27-alpine`, unprivileged ports `8080`/`8443`).
- Added `deploy/compose.yaml` using Fully-Qualified Image Names (`docker.io/library/mysql:8.4`, `docker.io/library/redis:7-alpine`, `docker.io/library/nginx:1.27-alpine`), rootless-safe host port mappings, env-driven secrets, healthchecks, and multi-channel workers (`game-ch1`, `game-ch2`).
- Added `deploy/nginx/vlcm.conf` (TLS 1.3, HTTP/2, HSTS, CSP, `64k` body limit, `limit_req_zone`, WebSocket upgrade, isolated immutable CDN vhost) and `deploy/migrations/001_initial_schema.sql`.
- Added `deploy/podman-up.ps1`, `deploy/podman-down.ps1`, `run.ps1`, and `run.sh`.

### Verified Tests
- **TypeScript & Vite build:** `tsc -b` (`0` errors), `tsc -p apps/client/tsconfig.json --noEmit` (`0` errors), Vite Client v2 production build in `324ms` (`42.6 kB` raw across JS/CSS/Workers/HTML, **`0` `.map` source maps**).
- **Native `zstd` check:** confirmed `node:zlib` `zstdCompress` available on local Node.js `v26.15.1`.
- **Automated tests (`npm test`):** **19/19 passed (0 failed, 0 skipped)** across 5 suites in `1346ms`:
  - `packages/protocol`: 4/4 (big-endian codec, UTF-8, multi-frame `FrameBatcher` + dedup, bounds/length validator).
  - `packages/security`: 8/8 (`scrypt` + password policy, `v1.` HMAC ticket tamper/expiry, ECDH P-256 + HKDF-SHA256 agreement, Ed25519 manifest tamper detection, sliding-window rate limiter & token bucket, **20 concurrent `EconomyLedger` debits / idempotency**, `HmacPowCaptchaVerifier`, `AuditLogger` redaction).
  - `packages/world-engine`: 4/4 (VMAP roundtrip + diagonal corner blocking, `AoiWorld` symmetry & dungeon `place` isolation, `WalkGuard` 0 rubber-band vs wallhack/speedhack clipping, `FixedTickScheduler`).
  - `packages/asset-pipeline`: 2/2 (`VRE1` AES-256-GCM + gzip roundtrip & tamper rejection, deterministic path & Ed25519 manifest verification).
  - `apps/game-server`: 1/1 full black-box E2E integration (API `/api/info` no GM leaks, PoW CAPTCHA + register, login + 4 channels, single-use ticket + replay `401`, ECDH `/api/v2/data-key`, role create/soft-delete/restore, WS binary Hello/SceneReady/Walk/Sit/Chat/BuyItem/Cast, `S114` duplicate-login kick, malformed packet `1002`, Admin CSRF/Token guards).
- **Browser E2E (`http://127.0.0.1:3199/`):** all steps passed — register (PoW), login, 4 channels, role creation (`Kiếm Khách100001 · Đào Hoa`), live `WEBGL2` rendering (`36–41 FPS` normal, `5 FPS` in `Treo máy siêu nhẹ`), click movement, `Nhân vật (C)`, `Hành lý (B)` + purchase (`×10 → ×11`), `Thiết lập (S)`, `Bản đồ (M)` teleport to `Tương Dương`, **`DOM 37` nodes closed / `44–49` open** (vs `12,414` on `42.96.16.138`), **`0` console errors, `0` failed network requests, `0` occluded HUD buttons** at `1280×720`.
- **Known minor note:** On narrow viewports (`542px`), top-right telemetry box overlaps top-left unit card (no overlap at `1280×720`); `podman` CLI was not on PATH inside the sandboxed shell, so `deploy/compose.yaml` & `Containerfile.*` are ready for local Podman execution via `.\deploy\podman-up.ps1`.
