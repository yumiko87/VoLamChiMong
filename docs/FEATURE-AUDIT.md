# Kiểm Toán Tính Năng Client ↔ Server (`VoLamChiMong` v0.3.0)

> Đối chiếu toàn bộ client gốc `build 7c1bebf98598` (`runtime/mongchiton-runtime/client-readable/v/7c1bebf98598/src/`) với server `runtime/mongchiton-runtime/server/src/`.

## 1. Tổng quan số liệu

| Hạng mục | Số lượng | Ghi chú |
|---|---:|---|
| Module UI client (`m-*.js`) | **101** | Bao gồm `m.js`, các panel gameplay, portal, web-login |
| Module gameplay server (`server/src/gameplay/*.cjs`) | **70** | Chưa tính `network/`, `auth/`, `admin/`, `vlcm-v2/` |
| Opcode C2S ghi trực tiếp (`.send(<id>`) | **63** | Chưa tính opcode tham số qua biến/hằng |
| Đã ráp nối hoàn chỉnh (v0.2.0) | **34** | Core world, combat, quest, equip, kungfu, social, PK, dungeon |
| Mới ráp nối trong v0.3.0 (**Nhóm A**) | **5** | `C2700` Đua Top, `C1163–1165` Hồng Bao, `C709` Ghép Đá Quý (`S724`), `C713` Hợp Thành (`S722`) |
| Mới ráp nối trong v0.4.0 (**Tích lũy & Kỳ Ngộ**) | **3** | `C2642→S2643/S2644` Nạp tích luỹ, `C2645→S2646/S2647` Tích tiêu, `C1242` Claim + API `/api/kyngo/*` (Tiền Trang 154 vật phẩm / 7 tab + Ngân Khố + Nhận Quà + Mỗi ngày tích lũy 1–24 ngày) |
| Stub sạch bằng `S112` (**Nhóm B**) | **19** | `[630, 746, 808, 1003, 1100, 1108–1119, 1192, 2771]` |
| Truy vấn danh sách thù địch cũ | **3** | `802, 803, 804` (phía `social`/enemy) — chưa triển khai Snoop |
| Hệ thống nhiệm vụ (`server/data/tasks.json`) | **541** | 507 publisher + 34 local; vá `type: 1` accept dialog mặc định cho 5 nhiệm vụ thiếu (`4010`, `3001`, `3002`, `16223`, `17860`) |

---

## 2. Đã ráp nối hoàn chỉnh (Fully Wired)

| Nhóm chức năng | Module client (`m-*.js`) | Module server (`gameplay/*.cjs`) | Trạng thái |
|---|---|---|---|
| **Nhân vật & Khung cơ bản** | `m-nhan-vat`, `m-anh-dai-dien`, `m-doi-ten`, `m-suc-manh`, `m-so-sanh`, `m-xem`, `m-xem-tin`, `m-xem-tran`, `m-ds-buff`, `m-keo-tha-thanh`, `m-dialog`, `m-list`, `m-tuong-tac`, `m-thiet-lap`, `m-am-luong`, `m-nhac-man-hinh-chinh` | `gameplay`, `appearance`, `combat-power`, `progression`, `death`, `dead-policy`, `titles`, `unlocks`, `vip` (qua `inventory`/`welfare`) | ✅ Hoàn chỉnh (đã vá giới tính & `SECT_BODY` `{1:152, 2:148, 3:150, 4:156}`) |
| **Bản đồ, Chiến đấu & Treo máy** | `m-bando`, `m-treo-may`, `m-kenh`, `m-gio-nhan-doi`, `m-cisha`, `m-co-bang`, `m-como` | `world`, `monsters`, `monster-ai`, `mob-speech`, `auto`, `pve-combo`, `drops`, `meditation`, `quest-spawns` | ✅ Hoàn chỉnh |
| **Nhiệm vụ (`tasks`)** | `m-nhiem-vu` | `tasks`, `quest-spawns` | ✅ Hoàn chỉnh (541 nhiệm vụ; `main.js:10636` xử lý `dialogs = []` cho `4010` bằng cách nhận trực tiếp) |
| **Hành lý, Cửa hàng & Kinh tế** | `m-hanh-ly`, `m-cua-hang`, `m-mua-do`, `m-thu-khoa`, `m-khoa-ruong`, `m-giao-dich`, `m-bb-ban-hang`, `m-hom-tu-chon`, `m-hop-moi`, `m-hop-vat-pham`, `m-tui-nhu-y`, `m-tui-thanh-tuu`, `m-nguyen-bao`, `m-rut-tpoint` | `inventory`, `item-buffs`, `depot`, `trade`, `stall`, `economy`, `economy-wire`, `reference-packs`, `vlcm-v2/enhancements` (`EconomyLedger`) | ✅ Hoàn chỉnh |
| **Rèn trang bị & Đá quý** | `m-cuong-hoa`, `m-da-quy`, `m-duc-lo`, `m-sua-do`, `m-tay-luyen-than-long`, `m-than-binh`, `m-tran-pham`, `m-do-co`, `m-xa-loi`, `m-quan-dinh`, `m-the-do-dang` | `equip-upgrade`, `equip-sets`, `tuteng`, `weapon`, `amulet`, `flying-effects` | ✅ Hoàn chỉnh (v0.3.0 thêm `C709` Ghép Đá Quý & `C713` Hợp Thành) |
| **Công pháp, Kinh mạch & Võ công** | `m-cong-phap`, `m-vo-cong`, `m-vo-cong-don`, `m-kinh-mach`, `m-dan-dien`, `m-canh-gioi`, `m-bi-quan`, `m-song-tu`, `m-ren-luyen` | `dugu`, `dck`, `gl18`, `dantian`, `jingjie`, `meridian`, `biguan`, `skill-rules`, `kungfu-common` | ✅ Hoàn chỉnh |
| **Thú cưỡi & Trợ chiến** | `m-thu-cuoi`, `m-thu-tro-chien`, `m-tro-chien`, `m-tro-chien-phu`, `m-ttb-bua`, `m-ttb-cam`, `m-ttb-chuy`, `m-ttb-the` | `mounts`, `wild-horses`, `mount-combat`, `mount-growth` | ✅ Hoàn chỉnh |
| **Xã hội, Bang hội & Kết hôn** | `m-chat`, `m-hao-huu`, `m-to-doi`, `m-bang-hoi`, `m-su-do`, `m-hon-nhan`, `m-tiec-cuoi`, `m-hong-bao`, `m-tang-hoa`, `m-thu` | `social`, `guild`, `mentor`, `wedding`, `feast`, `mail`, `voice`, `solo` | ✅ Hoàn chỉnh (v0.3.0 thêm `C1163–1165` Hồng Bao) |
| **Hoạt động, PK & Phó bản** | `m-hoat-dong`, `m-hslk`, `m-lien-dau`, `m-danh-vong`, `m-thanh-tuu`, `m-phuc-loi`, `m-xep-hang`, `m-dua-top`, `m-vong` | `arena`, `huashan`, `instances`, `activity`, `pvp`, `duel`, `prestige`, `achievements`, `welfare`, `ranking`, `luckycard` | ✅ Hoàn chỉnh (v0.3.0 thêm `C2700` → `S2705` Đua Top) |
| **Portal & Đăng nhập** | `m-portal`, `m-web-login`, `m-dang-nhap`, `m-tai` | `auth/portal`, `auth/accounts`, `vlcm-v2/enhancements` | ✅ Hoàn chỉnh (v0.3.0 điều hướng S1 cùng tab, gỡ GTM/3rd-party) |
| **ADD-SAFE build `29ee050459b0`** | (sẵn sàng, ngủ đông với build `7c1bebf98598`) | `doi-phai`, `hon-hoan`, `luc-long`, `thien-phu`, `yuanpan`, `van-bao` | ✅ Đã wire ở server |

---

## 3. Mới ráp nối trong v0.3.0 (Nhóm A)

| Chức năng | Opcode C2S → S2C | File server | Chi tiết triển khai |
|---|---|---|---|
| **Đua Top (`m-dua-top`)** | `C2700` (3 B: `u8 board, u16 page`) → `S2705` | [ranking.cjs](file:///d:/netMind/VoLamChiMong/runtime/mongchiton-runtime/server/src/gameplay/ranking.cjs) | Hỗ trợ 4 bảng (`1` Lực chiến, `2` Cấp, `3` Thành tựu, `4` Cảnh giới), phân trang 10 dòng/trang, bỏ qua nhân vật đã soft-delete. |
| **Hồng Bao tiệc cưới (`m-hong-bao`)** | `C1163` (8 B), `C1164` (4 B), `C1165` (0 B) → `S1176`/`S1177`/`S112` | [feast.cjs](file:///d:/netMind/VoLamChiMong/runtime/mongchiton-runtime/server/src/gameplay/feast.cjs) | Gửi lì xì theo số đồng, ăn tiệc tại bàn, nhận toàn bộ hồng bao chưa claim (`reward(r, 0, total)`). |
| **Ghép Đá Quý (`m-da-quy`)** | `C709` (7 B: `i16 slot, i32 itemId, u8 all`) → `S724` | [equip-upgrade.cjs](file:///d:/netMind/VoLamChiMong/runtime/mongchiton-runtime/server/src/gameplay/equip-upgrade.cjs) | Ghép 3 viên cùng loại → 1 viên cấp kế tiếp (`itemId + 1`), hỗ trợ ghép 1 lần hoặc ghép tất cả. |
| **Hợp Thành (`m-cuong-hoa`)** | `C713` (8 B) → `S722` (`op = 5`) + `S112` | [equip-upgrade.cjs](file:///d:/netMind/VoLamChiMong/runtime/mongchiton-runtime/server/src/gameplay/equip-upgrade.cjs) | Phản hồi đúng framing `S722` + thông báo `"Tính năng đang được phát triển (Hợp thành)."` (không treo panel). |
| **Giữ nguyên `dialogs` gốc cho `4010 Tỉnh Mộng`** | `S321` (`TaskInfo`) | [tasks.cjs](file:///d:/netMind/VoLamChiMong/runtime/mongchiton-runtime/server/src/gameplay/tasks.cjs) | Đã xác minh `main.js:10636` (`showPage([], 0, accept)`) chấp nhận nhiệm vụ thiếu `type: 1` trực tiếp; giữ nguyên byte-for-byte `tasks.json` theo `tasks.test.cjs`. |
| **Sửa giới tính trong `S1780` (Xem đồ)** | `C503` → `S1780` | [ranking.cjs](file:///d:/netMind/VoLamChiMong/runtime/mongchiton-runtime/server/src/gameplay/ranking.cjs) | Gửi đúng `r.sex || 0` thay vì hardcode `0`. |

---

## 4. Nhóm B & Thành phần bên thứ 3 — Thông báo `"Tính năng đang được phát triển"`

### 4.1. Module UI chưa có gameplay server (stub an toàn, không crash/disconnect)

| Module client | Opcode liên quan | Xử lý hiện tại |
|---|---|---|
| `m-chien-hon` | (chưa có handler) | UI giữ nguyên, opcode không xử lý trả `S112` |
| `m-cong-thanh` | (chưa có handler) | UI giữ nguyên, công thành chiến ngoài phạm vi bản local |
| `m-van-tieu` | (chưa có handler) | UI giữ nguyên |
| `m-tam-bao` | `1108–1119` | `app.cjs` trả `S112` `"Tính năng đang được phát triển"` |
| `m-phao` | (chưa có handler) | UI giữ nguyên |
| `m-nap-tich-luy` | `1242`, `2642` | **✅ Đã ráp nối ở v0.4.0** (`cumulative-gifts.cjs` → `S2643`/`S2644`) |
| `m-tieu-phi` | `2645` | **✅ Đã ráp nối ở v0.4.0** (`cumulative-gifts.cjs` → `S2646`/`S2647`) |
| Các opcode lẻ chưa có module | `630`, `746`, `808`, `1003`, `1100`, `1192`, `2771` | `app.cjs` trả `S112` `"Tính năng đang được phát triển"` |
| Truy vấn kẻ thù/dò xét cũ | `802`, `803`, `804` | Chưa có tính năng Snoop kẻ thù |

### 4.2. Liên kết bên thứ 3 đã gỡ sạch ở tầng serve-time

| Thành phần | URL / script gốc đã gỡ | Hành vi mới |
|---|---|---|
| Tracking / Analytics | `googletagmanager.com/gtm.js?id=GTM-WDRFDZDH`, `gtag(...)`, click-wrapper | Bị loại bỏ hoàn toàn trong `stripThirdPartyHtml()` cho `/`, `/choi/`, `/auto/` |
| Nạp thẻ (`m-nap`, `chunk-PDHAXXNK.js`) | `https://pay.tpl.vn/`, `https://ctv.tepaylink.vn/` | Giữ nút visible; thay host bằng `"Chưa mở"`, URL rỗng, bấm nút hiện toast `"Tính năng đang được phát triển"` |
| Tải Launcher (`chunk-VX66INII.js`) | `http://151.158.65.42/.../VLCM-Launcher-Dev.exe`, `https://cdn-mct.tepaylink.vn/launcher/VLCM-Launcher.exe` | Giữ nút visible; thay URL bằng `#dev`, bấm nút hiện toast `"Tính năng đang được phát triển"` |
| Discord (`portal-main.js`) | External `discord.gg` popup | Giữ nút visible; bấm nút hiện toast `"Tính năng đang được phát triển"` |
| Mở tab mới khi bấm S1 (`portal-main.js`) | `window.open("", "_blank")` | Vá serve-time cho cả `readable` & `original`: luôn `location.replace(aq)` trong cùng tab |

> **Lưu ý:** Toàn bộ vá JS nằm trong [client-patches.cjs](file:///d:/netMind/VoLamChiMong/runtime/mongchiton-runtime/server/src/client-patches.cjs) và áp dụng lúc phục vụ HTTP; không chỉnh sửa file gốc trong `client/` hay `client-readable/`, bảo toàn `npm run client:verify` (**316/316 OK**).
