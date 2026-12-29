# Đặc tả Giao thức Mạng — VoLamChiMong (`protoVersion: 3`)

## 1. Khung gói nhị phân WebSocket (6-byte Big-Endian)

Giữ **tương thích 100%** với cả `42.96.16.138` (`7c1bebf98598`), `play.kyucvlcm.click` (v2) và `Vo-lam-chi-mong-Offline`:

```
+----------------+--------------------+---------------------------+
| u16 length (2) | i32 packetId (4)   | payload (length - 6 B)    |
+----------------+--------------------+---------------------------+
```
- **Endianness:** Big-Endian (`DataView`).
- **Giới hạn:** `6 <= length <= 65535`.
- **Chuỗi (`str`):** `u16 byteLen | UTF-8 bytes`.
- **Đa frame:** Một WS binary message có thể chứa nhiều frame nối tiếp; cả server (`decodeFrames`) và client (`FrameBatcher`) đều hỗ trợ gom/tách tự động.
- **Endpoint WS:** `wss://<host>/ws?dv=<dataVersion>` hoặc `wss://<host>/server/<serverId>/ws?dv=<dataVersion>`.

## 2. Bảng Opcode Chính (Phase 1)

### Client → Server (`C2S`)
| Opcode | Tên | Body | Ghi chú |
|---:|---|---|---|
| `1` | `Hello` | `str token, u32 roleId` | Xác thực phiên & chiếm quyền socket |
| `2` | `SceneReady` | `u32 sceneId` | Hoàn tất nạp map, đăng ký AOI |
| `3` | `Stop` | `i16 x, i16 y` | Dừng tại tọa độ (kiểm tra `WalkGuard`) |
| `4` | `Chat` | `u8 channel, str text, str target?` | `<=300` ký tự, rate-limited |
| `6` | `Attack` | `u32 targetId, u16 skillId` | Đánh thường (6 B cố định) |
| `9` | `LeaveGame` | — | Thoát nhân vật chủ động |
| `200` | `Cast` | `u32 skillId, u32 targetId, i16 x, i16 y` | Thi triển kỹ năng |
| `260` | `UseItem` | `u16 slot, u32 itemId` | Dùng vật phẩm/bình thuốc |
| `261` | `EquipItem` | `u16 slot, u32 itemId` | Trang bị đồ (kiểm tra cấp/phái) |
| `262` | `BuyItem` | `u32 itemId, u16 count, str idemKey` | Mua từ cửa hàng (`EconomyLedger`) |
| `263` | `SellItem` | `u16 slot, u16 count, str idemKey` | Bán vật phẩm (`EconomyLedger`) |
| `270` | `Pickup` | `u32 dropId` | Nhặt vật phẩm rơi |
| `355` | `Sit` | `u8 on` | Đả tọa / Ngồi thiền (chặn ô bit 8) |
| `370` | `AttrSheet` | — | Yêu cầu bảng thuộc tính |
| `371` | `AddStat` | `u8 statIndex, u16 amount` | Cộng điểm tiềm năng |
| `819` | `Jump` | `i16 toX, i16 toY` | Khinh công (tiêu PP) |
| `1120` | `AutoConfig` | `u8 hpPct, u8 mpPct, u8 autoLoot` | Cấu hình treo máy |
| `1122` | `AutoToggle` | `u8 enabled` | Bật/tắt tự đánh |
| `2040` | `TeleportQuote` | `u32 sceneId` | Báo giá dịch chuyển |
| `2041` | `Teleport` | `u32 sceneId, i16 x?, i16 y?` | Dịch chuyển nhanh |
| `10003` | `Pong` | `f64 clientTime` | Phản hồi ping |
| `10051` | `Transport` | `u32 portalId` | Qua cổng (kiểm tra khoảng cách `<= 2`) |
| `10061` | `Walk` | `i16 startX, i16 startY, u8 count, u8[] dirs` | Di chuyển chuỗi hướng `0..7` |
| `40301` | `Heartbeat` | `u32 seq` | Giữ kết nối (v2) |

### Server → Client (`S2C`)
| Opcode | Tên | Ý nghĩa |
|---:|---|---|
| `101` | `Welcome` | Thông tin nhân vật, stats, scene, ví tiền |
| `102` | `EnterScene` | Vào bản đồ (`sceneId, name, w, h, x, y, vmapBase64/flags`) |
| `103` / `104` | `EntityEnter` / `EntityLeave` | AOI xuất hiện / biến mất |
| `105` / `106` / `107` | `EntityWalk` / `EntityStop` / `EntityPos` | Đồng bộ di chuyển / kéo về vị trí hợp lệ (`WalkGuard`) |
| `108` | `Chat` | Phát tin nhắn chat đa kênh |
| `109` | `Attack` | `u32 attacker, u32 target, i32 skill, i32 dmg, u8 flags, i32 hp` (`flags \|= 4` khi kết liễu) |
| `110` / `212` | `EntityHp` / `EntityMp` | Cập nhật HP / MP |
| `111` / `118` | `EntityDead` / `DeathRecap` | Tử vong + **Nguyên nhân tử trận** (v2) |
| `112` | `Notice` | Thông báo hệ thống |
| `114` | `Kick` | Lý do ngắt kết nối (ngừng auto-reconnect) |
| `116` | `EntityLook` | Ngoại hình (ngồi, cưỡi, bay, cảnh giới) |
| `240` / `241` / `850` | `ItemDefs` / `BagSnapshot` / `Wallet` | Danh mục vật phẩm, túi đồ, ví tiền |
| `250` / `251` | `DropSpawn` / `DropRemove` | Đồ rơi trên đất |
| `820` / `822` / `823` | `JumpFly` / `JumpPp` / `JumpReject` | Đồng bộ khinh công & thể lực PP |
| `2380` | `PveCombo` | Liên trảm PVE |
| `10002` | `Ping` | Ping định kỳ `5s` |

## 3. HTTP Portal API & Extensions
- `GET /api/info` → `{ ok, now, dataVersion, protoVersion: 3 }` (**ẩn cờ GM**).
- `GET /api/captcha/challenge` → sinh bài toán Proof-of-Work HMAC (khi `CAPTCHA_PROVIDER=pow`).
- `POST /lapi/register`, `/lapi/login`, `/lapi/forget`, `/lapi/logout`, `GET /lapi/servers`, `POST /lapi/ticket`, `POST /lapi/resolve`.
- `POST /api/login` & `/server/:serverId/api/login` → hỗ trợ nén **`zstd`** (fallback `gzip`).
- `POST /api/channel/select` → chọn `Kênh 1..4`.
- `POST /api/role/{list,random-name,create,delete,deleted,restore}` → 4 slot, 4 môn phái mặc định, xóa mềm & khôi phục.
- `POST /api/v2/data-key` → trao đổi khóa **ECDH P-256 + HKDF-SHA256** theo phiên đã xác thực.
