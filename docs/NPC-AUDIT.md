# Kiểm Toán NPC Buôn Bán & Chức Năng — VoLamChiMong v0.6.0

## 1. 7 Nguyên Nhân Gốc Đã Khắc Phục (bao gồm lỗi **Linh Lộ biến mất khỏi shop Lưu Thủ Nghĩa**)
1. **`C266 → S246` thiếu nạp trước `S240` (`held(ws, goods)`) — NGUYÊN NHÂN CHÍNH:**
   - Trong client gốc (`chunk-ZA7VZY6M.js:89-96`), `ShopPanel.buildList()` chạy `let G = w.def(F.id); G && (...)` và **không bao giờ gọi `askDefs()`** cho danh sách `S246`.
   - Vì `loginDefs` chỉ nạp `coreDefs` lúc đăng nhập, toàn bộ vật phẩm publisher (kể cả **`30301 Linh Lộ`** cho nhiệm vụ `4061 Mua Thuốc`, **`30101 Quy Đơn`**, **`101111 Mộc Côn`**, **`20005 Đùi Gà Thơm Phức`**, bí kíp `52006..57001`) đều **bị ẩn hoàn toàn** dù server có gửi trong `S246`.
   - **Đã sửa:** Gọi `held(ws, goods)` ngay trước `send(ws, 246, ...)` trong `inventory.cjs` `shop(ws, 266)`.
2. **`tasks.cjs` `C300` che mất menu thương nhân khi có nhiệm vụ:** Nay luôn gắn `shopType > 0` và `{ id: 2, name: 'Giao dịch', kind: 1 }` vào `S320` ngay cả khi NPC đang có nhiệm vụ (ví dụ `1010 Khúc Liên Thành`, `1030 Lưu Thủ Nghĩa`).
3. **Thiếu 5 thương nhân thật trong `MERCHANT_CATS` / `merchant()`:** Đã bổ sung `1638`, `1650`, `1739`, `1090`, `1680`.
4. **Loại nhầm NPC `type === 2`:** Đã bỏ ràng buộc `n.type === 3` trong `merchant()` (`1090`, `1680`).
5. **Phân loại sai sách kỹ năng (`kind === 5`) vào `Tạp Hóa`:** Đã tách `kind === 5` → `'book'` để toàn bộ **12 bí kíp publisher thật** (`52006..52009`, `53001..53007`, `57001`) về đúng `1650 Nhiễm Tư Vực [Bí Kíp]`.
6. **Thiếu hàng chuẩn cho `Tạp Hóa`, `Tiểu Nhị`, `Thú Cưỡi`, `Thành Chiến`:** Đã map đúng vật phẩm thật (tất cả đều có định nghĩa `S240` + icon cục bộ):
   - Nhiệm vụ `4061 Mua Thuốc` → `1030 Lưu Thủ Nghĩa` bán **`30301 Linh Lộ`** (`20` đồng).
   - Nhiệm vụ `5400 Mua Đùi Gà` → `1090 Giả Ý Bính` bán **`20005 Đùi Gà Thơm Phức`** (`50` đồng).
   - Nhiệm vụ `5600 Chuyển Trang Sức` → `1640 Lưu Tư Vũ` bán **`110101 Ngọc Trạc`** (`150` đồng).
7. **`C267` mua hàng dùng giá gốc thay vì giá hiển thị ở `S246`:** Đã chuyển sang kiểm tra và trừ tiền theo `goods.find(g => g.id === itemId).buyPrice`.

## 2. Danh Sách 15 NPC Buôn Bán Đã Kiểm Toán (15/15 Có `S240`, `S246`, Giao Dịch Thật)

| ID | Tên NPC | Biệt danh | Bản đồ | `shopType` | Nhóm hàng | Hàng chính / Nhiệm vụ |
|---:|---|---|---|---:|---|---|
| `1010` | Khúc Liên Thành | Thợ Rèn | `20001` Chung Nam Sơn 2 | 1 | `weapon` | 10 vũ khí publisher |
| `1020` | Ngô Mãn Nguyệt | Gấm Vóc | `20001` Chung Nam Sơn 2 | 3 | `armor` | 32 giáp/y phục publisher |
| `1030` | Lưu Thủ Nghĩa | Thuốc | `20001` Chung Nam Sơn 2 | 4 | `medicine` | 7 thuốc publisher (`30101..30401`, **có `30301 Linh Lộ` cho Q4061**) |
| `1040` | Tạ Đỉnh Thiên | Tạp Hóa | `20001` Chung Nam Sơn 2 | 5 | `sundries` | `1019`, `20005`, `30401`, `9101`, `1002`, 6 cung tiễn `31101..31106`, `1012`, `1201`, `1209` |
| `1050` | Ôn Như Ngọc | Trang Sức | `20001` Chung Nam Sơn 2 | 3 | `jewelry` | 12 trang sức publisher |
| `1090` | Giả Ý Bính | Tiểu Nhị | `20002` Tương Dương | 5 | `sundries` | **`20005 Đùi Gà Thơm Phức` (Q5400)**, `1019`, `9101`, `1002`, `30401`, `1201` |
| `1638` | Vương Quần | Vũ Khí | `20002` Tương Dương | 1 | `weapon` | 40 vũ khí publisher |
| `1639` | Thạch Ba Đào | Thuốc | `20002` Tương Dương | 4 | `medicine` | 15 thuốc publisher (incl. `30107 Huyết Sâm`, `30301..30304`) |
| `1640` | Lưu Tư Vũ | Trang Sức | `20002` Tương Dương | 3 | `jewelry` | 42 trang sức publisher (incl. **`110101 Ngọc Trạc` Q5600**) |
| `1642` | Lý Nguyên Chân | Gấm Vóc | `20002` Tương Dương | 3 | `armor` | 112 giáp/y phục publisher |
| `1647` | Mã Lục | Thú Cưỡi | `20002` Tương Dương | 6 | `mount` | `121101..124101` trang bị ngựa, `30401 Cỏ Khô`, pet/mount items |
| `1650` | Nhiễm Tư Vực | Bí Kíp | `20002` Tương Dương | 5 | `book` | **12 bí kíp publisher thật** (`52006..52009`, `53001..53007`, `57001`, 30k–500k đồng) |
| `1680` | Ngự Sứ | Thành Chiến | `20002` Tương Dương | 4 | `war` | 15 thuốc/vật phẩm công thành (`30101..30304`, `30107`, `1019`, `721636 Lệnh Bài Hồi Sinh`) |
| `1739` | Chủ Tiệm Tạp Hóa | *(trống)* | `20002` Tương Dương | 5 | `sundries` | 22 vật phẩm publisher (`1002`, `1019`, `9101`, `20005`, 18 mũi tên `31101..31306`) |
| `1723` | Mã Tam | Luyện Ngựa | `20030` Trại Ngựa | 6 | `mount` | 4 trang bị ngựa publisher (`121101..124101`) |

## 3. Ghi Chú NPC Chức Năng (`npc-menus.cjs` — `kind: 0`)
17 NPC chức năng tại `20002` Tương Dương giữ nguyên dữ liệu bắt từ server gốc (`resolved-data/captured/npc-menus.json`): `1080`/`1732` Thủ Khố, `1120` Thiên Trúc Tăng, `1641` Trần Mặc, `1655` Thần Y, `1656` Truyền Tống, `1680` Ngự Sứ (kèm `Giao dịch` + menu Thành Chiến), `1681` Lục Tiểu Phụng, `1689` Đại Hội Tỷ Võ, `1708` Lôi Đại Thiết, `1709` Phạm Xảo Tượng, `1725` Nghiêm Thiên Kiêu, `1727` Sứ Giả Hoạt Động, `1731` Hòa Trác, `1773` Huấn Luyện Thú, `1987` Thu Hương, `9997` Sóc Báu.
