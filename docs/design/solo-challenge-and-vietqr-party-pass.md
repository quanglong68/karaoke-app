# Tài liệu Thiết Kế: Daily Solo Challenge, Hũ Mì Tôm VietQR & Vé Chủ Phòng 32h (`Karaoke Battle`)

> **Ngày:** 2026-12-04 | **Phạm vi:** Cả hai (FE + BE) | **Trạng thái:** Đã khóa hiểu biết (Understanding Lock) & Sẵn sàng triển khai

---

## 1. Tóm tắt hiểu biết (Understanding Lock)

- **Thử thách Solo Hôm Nay (Chống Empty Lobby):** Người chơi đơn lẻ vào sảnh có thể bấm ngay nút *"Thử thách Solo Hôm Nay"* để hát nối 3 bài hát Hot ngẫu nhiên theo ngày, chấm điểm bằng đúng bộ máy DTW + Levenshtein hiện có, ghi danh lên **Bảng Xếp Hạng Solo Hôm Nay**, kèm nút *"Khoe điểm thách đấu hội bạn"*.
- **Hũ Mì Tôm Sinh Viên Đỗ Nghèo Khỉ (`10.000đ / 20.000đ`) & Vé Chủ Phòng (`3.000đ`):** Dùng chung tài khoản MBBank + SePay Webhook (tiền tố mã đơn `KRKPASS...` / `KRKTIP...`), không bắt người chơi tạo tài khoản.
- **Cộng bù giờ ngủ đêm (`23h00 – 07h00`):** Vé Chủ Phòng mặc định `3.000đ` có thời hạn **32 giờ** (= 24h mở máy + 8h bù ngủ đêm), cấp **Mã Vé 6 ký tự** để nhập lại trên bất kỳ thiết bị nào, mở phòng tới **12 người** + cho phép chỉnh nhanh số vòng (`3–10`) & thời gian đập chuông (`3–10s`). Hũ mì tôm tặng **Vương miện Đại Gia Mì Tôm 30 ngày** hiển thị cạnh tên trong phòng.
- **Màn hình báo giờ ngủ máy chủ (`23h00 – 07h00`):** Hiển thị thông báo dễ thương với mascot Miu khi server ngủ đêm, nhấn mạnh vé đã được cộng bù +8h.

---

## 2. Data Model (`V5__solo_challenge_and_supporter_pass.sql`)

- Mở rộng `game_config`: `party_pass_price_vnd (3000)`, `party_pass_duration_hours (32)`, `party_pass_max_players (12)`, `tip_goal_monthly_vnd (300000)`.
- `payment_orders`: lưu đơn `PARTY_PASS` / `TIP`, `order_code` (`KRK...`), `amount_vnd`, `status` (`PENDING` / `PAID` / `EXPIRED`), `pass_code`, `sepay_ref`.
- `supporter_passes`: lưu `pass_code` (6 ký tự), `pass_type` (`PARTY_PASS` / `TIP`), `owner_name`, `amount_vnd`, `expires_at`.
- `solo_daily_scores`: lưu bảng xếp hạng Solo theo `challenge_date`.

---

## 3. API Contract

- **`GET /api/solo/daily`** → danh sách tối đa 3 bài hát của ngày hôm nay (không lộ lyrics/pitch trước khi hát) + Top 10 `solo_daily_scores`.
- **`POST /api/solo/evaluate/{songId}`** → tái sử dụng `PerformanceScorer` chấm điểm từng bài + trả về `referenceLyrics`.
- **`POST /api/solo/finish`** → lưu tổng điểm 3 bài, trả về `{ rank, totalPlayersToday, totalScore, leaderboard }`.
- **`GET /api/support/summary`** → `{ monthlyRaisedVnd, monthlyGoalVnd, partyPassPriceVnd, partyPassDurationHours, partyPassMaxPlayers, recentSupporters, sepayConfigured, sleepCompensationNote }`.
- **`POST /api/support/orders`** → tạo đơn VietQR (`KRKPASS...` / `KRKTIP...`).
- **`GET /api/support/orders/{orderCode}`** → kiểm tra trạng thái thanh toán & nhận `passCode`.
- **`POST /api/support/sepay-webhook`** → xác thực `Authorization: Apikey ...` constant-time, khóa bi quan chống cộng trùng, cấp `SupporterPass` và nâng cấp phòng đang mở (nếu có `roomId`).
- **`GET /api/support/passes/{passCode}`** → kiểm tra vé còn hạn khi người chơi đổi thiết bị.
