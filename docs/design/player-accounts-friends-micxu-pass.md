# Thiết kế: Tài khoản Người chơi, Đổi Avatar, Kết bạn, Vé Phòng MicXu & Dọn FE Azure

> Ngày chốt: 2026-12-08 · Dự án: Karaoke Battle (`f:\karaoke-app`) · Trạng thái: Đã được user phê duyệt

---

## 1. Tóm tắt hiểu biết & Ranh giới tính năng

- **Tài khoản người chơi đã đăng nhập (`Google Sign-In 1-click` hoặc `Username/Email + Mật khẩu`):**
  - Sở hữu Ví `MicXu` gắn cố định 1-1 với tài khoản (không lo lộ/mất mã 6 ký tự).
  - Điểm danh 7 ngày Free nhận quà sân khấu & `MicXu`.
  - Đổi Avatar (chọn từ 12 preset cute/âm nhạc có sẵn **hoặc** tải ảnh thật `<= 2MB` lên Cloudinary tự cắt vuông `256×256`), đổi tên hiển thị, bio ngắn (`<= 120` ký tự), đổi mật khẩu.
  - Kết bạn (chỉ giữa các tài khoản đã đăng nhập): Tìm bạn theo tên/username/`#KRKxxxx`, kết bạn trực tiếp với người chơi đã đăng nhập trong phòng, Chấp nhận / Từ chối / Hủy kết bạn / Chặn (Block), xem trạng thái Online / Đang ở phòng nào, Mời bạn vào phòng 1 chạm (popup thông báo realtime).
  - **Mua Vé Phòng VIP trực tiếp bằng `MicXu`** (`30 Xu = 1 ngày + 8h`, `180 Xu = 7 ngày`, `500 Xu = 30 ngày`, cộng dồn thời hạn).
  - **Chống xài ké VIP:** Mỗi tài khoản VIP (hoặc mã Pass cũ) chỉ giữ **tối đa 1 phòng VIP đang hoạt động cùng lúc**.
- **Khách chơi nhanh (`Guest`):**
  - Chơi hát & chat trong phòng ngay không cần đăng ký/đăng nhập.
  - **Khóa kết bạn 2 chiều:** Guest không thấy/không dùng được chức năng kết bạn, và tài khoản đã đăng nhập cũng không thể kết bạn với Guest (nhãn `Khách` hiển thị rõ).
  - Khi Guest bấm vào **Donate / Điểm danh / Quà tặng / Mua Vé Phòng** $\rightarrow$ hiện hộp thoại 2 lựa chọn:
    1. **`🚀 Đăng ký tài khoản ngay`** (10 giây — nhận MicXu, Điểm danh 7 ngày Free, Quà tặng, Mua Vé Phòng VIP & Kết bạn).
    2. **`🥹 Bố thí cho Dev cute (không cần vé phòng)`** (chuyển khoản VietQR ủng hộ bình thường, lên bảng vàng tri ân, không cần tài khoản).
  - Vẫn giữ nút ẩn gọn `Nhập mã Pass cũ` để ai còn mã VIP cũ chưa hết hạn (như `2V7G7X`) vẫn dùng được.
- **Khu vực Nạp / Donate 2 mục rõ ràng:**
  1. **`💝 Donate cho Dev cute`** — ủng hộ tự nguyện từ `3.000đ` (vẫn hiện Top Donate + `PREMIUM` từ `50.000đ`, và tự cộng `MicXu` nếu đang đăng nhập).
  2. **`🎟️ Nạp MicXu & Mua Vé Phòng VIP`** — nạp `MicXu` (`1.000đ = 10 Xu`, `+10%` từ `20k`, `+20%` từ `50k`) và đổi ngay gói Vé Phòng VIP bằng `MicXu`.
- **Hạ tầng Azure / Vercel:**
  - Frontend chỉ tồn tại duy nhất trên **Vercel** (`https://karaoke.adapt.id.vn`).
  - Xóa bỏ container `karaoke-prod-frontend` trên Azure VPS; Caddy (`karaoke-api.adapt.id.vn`) proxy thẳng vào `127.0.0.1:8088` (`karaoke-prod-backend`), chặn `/actuator/*` (`404`), giữ nguyên bảo vệ `X-Forwarded-For` và `encode zstd gzip`.

---

## 2. Data Model (`V8__player_accounts_friends_and_vip.sql`)

- **`player_accounts`**:
  - `id VARCHAR(36) PRIMARY KEY` (UUID)
  - `username VARCHAR(32) NOT NULL UNIQUE` (lowercase `[a-z0-9_.]`, 3–24 ký tự)
  - `email VARCHAR(160) UNIQUE` (nullable)
  - `password_hash VARCHAR(100)` (BCrypt 12, nullable nếu chỉ login Google)
  - `google_sub VARCHAR(128) UNIQUE` (nullable)
  - `display_name VARCHAR(48) NOT NULL`
  - `avatar_url VARCHAR(512) NOT NULL DEFAULT 'preset:mic-star'`
  - `bio VARCHAR(160) NOT NULL DEFAULT ''`
  - `player_tag VARCHAR(16) NOT NULL UNIQUE` (`KRK` + 4 số/ký tự dễ tìm)
  - `wallet_code VARCHAR(16) NOT NULL UNIQUE REFERENCES user_wallets(wallet_code)`
  - `vip_expires_at TIMESTAMPTZ` (nullable; thời hạn Vé Phòng VIP tích lũy)
  - `is_premium BOOLEAN NOT NULL DEFAULT FALSE`
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **`player_sessions`**:
  - `token_hash VARCHAR(64) PRIMARY KEY` (SHA-256 hex)
  - `player_id VARCHAR(36) NOT NULL REFERENCES player_accounts(id) ON DELETE CASCADE`
  - `expires_at TIMESTAMPTZ NOT NULL` (30 ngày)
  - `last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `ip VARCHAR(64)`, `user_agent VARCHAR(256)`
- **`friendships`**:
  - `id BIGSERIAL PRIMARY KEY`
  - `requester_id VARCHAR(36) NOT NULL REFERENCES player_accounts(id) ON DELETE CASCADE`
  - `addressee_id VARCHAR(36) NOT NULL REFERENCES player_accounts(id) ON DELETE CASCADE`
  - `status VARCHAR(16) NOT NULL` (`PENDING` | `ACCEPTED` | `BLOCKED`)
  - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `CHECK (requester_id <> addressee_id)` + Unique expression index chống trùng 2 chiều `(LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id))`.
- **Cột mở rộng trên bảng hiện có:**
  - `payment_orders`: `account_id VARCHAR(36) REFERENCES player_accounts(id) ON DELETE SET NULL`, `purpose VARCHAR(24) NOT NULL DEFAULT 'DONATE_DEV'` (`DONATE_DEV` | `TOPUP_MICXU`).
  - `supporter_passes`: `account_id VARCHAR(36) REFERENCES player_accounts(id) ON DELETE SET NULL`.

---

## 3. API Contract chi tiết

### 3.1. Auth, Hồ sơ & Avatar (`/api/auth/**`, `/api/players/**`)
| Method & Path | Auth | Request | Response (`200 OK`) | Lỗi chính |
|---|---|---|---|---|
| `GET /api/players/config` | Public | — | `{ googleClientId, avatarPresets[], vipPackages[] }` | — |
| `POST /api/auth/register` | Public | `{ username, password, displayName?, email? }` | `{ token, player: PlayerProfileDto }` | `400 INVALID_USERNAME / WEAK_PASSWORD`, `409 USERNAME_TAKEN / EMAIL_TAKEN` |
| `POST /api/auth/login` | Public | `{ identifier, password }` | `{ token, player: PlayerProfileDto }` | `401 INVALID_CREDENTIALS`, `429 LOGIN_LOCKED` |
| `POST /api/auth/google` | Public | `{ idToken }` | `{ token, player: PlayerProfileDto, isNewAccount }` | `401 INVALID_GOOGLE_TOKEN`, `503 GOOGLE_AUTH_NOT_CONFIGURED` |
| `GET /api/auth/me` | Bearer | — | `PlayerProfileDto` | `401 AUTH_REQUIRED` |
| `POST /api/auth/logout` | Bearer | — | `{ ok: true }` | `401 AUTH_REQUIRED` |
| `PUT /api/auth/profile` | Bearer | `{ displayName?, bio?, avatarPreset? }` | `PlayerProfileDto` | `400 INVALID_PROFILE / INVALID_AVATAR_PRESET` |
| `POST /api/auth/avatar` | Bearer | `multipart/form-data` (`file <= 2MB`, JPEG/PNG/WebP) | `PlayerProfileDto` | `400 INVALID_IMAGE / FILE_TOO_LARGE`, `503 CLOUDINARY_NOT_CONFIGURED` |
| `PUT /api/auth/password` | Bearer | `{ currentPassword?, newPassword }` | `{ ok: true, token }` (xoay token mới, hủy các phiên cũ) | `400 WEAK_PASSWORD`, `401 INVALID_CURRENT_PASSWORD` |
| `POST /api/auth/vip-pass/buy` | Bearer | `{ packageId }` (`DAY_1` 30 Xu / `WEEK_1` 180 Xu / `MONTH_1` 500 Xu) | `{ packageId, coinsSpent, grantedHours, vipExpiresAt, player }` | `400 INVALID_VIP_PACKAGE / INSUFFICIENT_COINS` |

`PlayerProfileDto`:
```json
{
  "id": "uuid",
  "username": "longdq",
  "email": "long@example.com",
  "displayName": "Quang Long",
  "avatarUrl": "https://res.cloudinary.com/... | preset:mic-star",
  "bio": "Mê hát ballad",
  "playerTag": "KRK4829",
  "walletCode": "TLHU79",
  "coinBalance": 120,
  "totalCoinsEarned": 600,
  "totalGiftsSent": 4,
  "checkinStreak": 3,
  "checkedInToday": true,
  "nextCheckinDay": 4,
  "inventory": { "rose": 5 },
  "hasPassword": true,
  "hasGoogle": true,
  "vipActive": true,
  "vipExpiresAt": "2026-12-15T00:00:00Z",
  "isPremium": false,
  "createdAt": "2026-12-08T00:00:00Z"
}
```

### 3.2. Bạn bè & Mời vào phòng (`/api/friends/**`) — Bắt buộc Bearer (`401 AUTH_REQUIRED` nếu Guest)
| Method & Path | Request | Response | Lỗi chính |
|---|---|---|---|
| `GET /api/friends` | — | `{ friends[], incomingRequests[], outgoingRequests[], blocked[], pendingInvites[] }` | `401 AUTH_REQUIRED` |
| `GET /api/friends/search?q=...` | Query `q` (>=2 ký tự: tên/username/tag) | `PlayerSearchResultDto[]` (chỉ tài khoản đã đăng nhập, ẩn người đã chặn, kèm `relationStatus`) | `400 SEARCH_QUERY_TOO_SHORT` |
| `POST /api/friends/request` | `{ targetPlayerId }` | `FriendRequestDto` (push STOMP `FRIEND_REQUEST`) | `400 CANNOT_FRIEND_SELF`, `403 PLAYER_BLOCKED`, `404 PLAYER_NOT_FOUND`, `409 ALREADY_FRIENDS / REQUEST_EXISTS` |
| `POST /api/friends/accept/{friendshipId}` | — | `FriendDto` (push STOMP `FRIEND_ACCEPTED`) | `403 FORBIDDEN`, `404 REQUEST_NOT_FOUND` |
| `POST /api/friends/decline/{friendshipId}` | — | `{ ok: true }` | `403 FORBIDDEN`, `404 REQUEST_NOT_FOUND` |
| `DELETE /api/friends/{targetPlayerId}` | — | `{ ok: true }` | `404 FRIENDSHIP_NOT_FOUND` |
| `POST /api/friends/block/{targetPlayerId}` | — | `{ ok: true }` | `400 CANNOT_BLOCK_SELF`, `404 PLAYER_NOT_FOUND` |
| `DELETE /api/friends/block/{targetPlayerId}` | — | `{ ok: true }` | `404 BLOCK_NOT_FOUND` |
| `POST /api/friends/invite` | `{ targetPlayerId, roomId }` | `RoomInviteDto` (push STOMP `ROOM_INVITE` tới `/topic/player/{targetPlayerId}`) | `403 NOT_FRIENDS`, `404 ROOM_NOT_FOUND`, `409 ROOM_FULL / ROOM_PLAYING` |

### 3.3. Phòng chơi, Quà tặng & Donate (nâng cấp)
- **`POST /api/rooms/create` & `POST /api/rooms/join`:** Nhận thêm optional header `Authorization: Bearer <token>`.
  - Nếu có tài khoản đăng nhập: tự điền `accountId`, `avatarUrl`, `isGuest = false`, dùng `vipActive` / `isPremium` của tài khoản để mở phòng VIP (không cần nhập mã); vẫn cho phép `passCode` cũ làm fallback.
  - **Khóa 1 phòng VIP hoạt động:** Nếu `accountId` hoặc `passCode` đã sở hữu 1 phòng VIP đang tồn tại $\rightarrow$ trả `409` với code `VIP_ROOM_ALREADY_ACTIVE` + `message` kèm mã phòng cũ.
- **`POST /api/gifts/checkin | /buy | /send`:** Bắt buộc tài khoản đăng nhập (`Authorization: Bearer`) và tự lấy `walletCode` từ tài khoản (chặn hoàn toàn Guest `401 AUTH_REQUIRED`).
- **`POST /api/support/orders`:** Nhận thêm `purpose` (`DONATE_DEV` | `TOPUP_MICXU`) và optional `Authorization: Bearer`:
  - `TOPUP_MICXU` yêu cầu đã đăng nhập (`401 AUTH_REQUIRED`), SePay thanh toán xong tự cộng `MicXu` vào tài khoản (không cấp mã Pass rời — user dùng `MicXu` mua Vé Phòng VIP bất cứ lúc nào!).
  - `DONATE_DEV` cho phép cả Guest ("Bố thí cho Dev cute" — không cần tài khoản/vé phòng) lẫn tài khoản đăng nhập (lên Top Donate + cộng luôn `MicXu` thưởng!).

---

## 4. Nhật ký quyết định (Decision Log)

1. **Auth Token:** Chọn Opaque 256-bit DB Session (`player_sessions`, SHA-256) + `Authorization: Bearer` thay vì HttpOnly Cookie / Stateless JWT $\rightarrow$ hoạt động ổn định cross-origin (Vercel + Safari iOS + STOMP WebSocket), thu hồi tức thì khi logout/đổi mật khẩu, YAGNI.
2. **Kinh tế Vé Phòng:** Chuyển sang mua Vé Phòng VIP bằng `MicXu` gắn vào tài khoản + khóa 1 phòng VIP hoạt động cùng lúc thay vì mã 6 ký tự dùng chung nhiều máy $\rightarrow$ triệt tiêu chia sẻ mã xài ké, thống nhất 1 đơn vị Xu cho cả Quà tặng lẫn Vé Phòng.
3. **Guest Mode:** Giữ 100% trải nghiệm vào phòng hát ngay không cần đăng nhập; khóa kết bạn 2 chiều và thêm hộp thoại 2 lựa chọn khi Guest chạm vào Donate (`Đăng ký ngay` vs `Bố thí cho Dev cute`).
4. **Hạ tầng FE:** Giữ duy nhất Vercel cho Frontend, gỡ container `karaoke-prod-frontend` trên Azure VPS để Caddy trỏ thẳng `karaoke-prod-backend` qua loopback `127.0.0.1:8088`.
