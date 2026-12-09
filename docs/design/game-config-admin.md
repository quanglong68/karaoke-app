# Admin cấu hình game

## Tóm tắt hiểu biết

- Admin hiện chỉ quản lý bài hát; các con số vận hành game đang hard-code trong BE/FE.
- Thêm một bộ cấu hình game lưu DB, admin sửa qua tab mới trong trang quản trị.
- Mỗi phòng chụp lại cấu hình tại thời điểm tạo; phòng đang chơi không bị đổi giữa ván.
- Không cho sửa thời lượng phát nhạc của từng bài (`listenDuration` giữ nguyên theo file nhạc).
- Thuật toán chấm cao độ giữ nguyên; chỉ mở ngưỡng điểm đạt và trọng số phần lời.

## Giả định

- Chỉ tài khoản admin hiện có được sửa; mọi lần lưu ghi audit log.
- Có nút khôi phục mặc định.
- Dòng cấu hình thiếu/hỏng → dùng bộ mặc định, không làm hỏng phòng.
- Giới hạn được kiểm ở cả FE và BE; BE là nguồn tin cuối cùng.
- Chỉ áp dụng cho phòng mới. Không versioning/lịch sử cấu hình.

## Data model

Bảng `game_config` (một dòng `id = 1`), migration `V3__game_config.sql`:

| Cột | Kiểu | Mặc định | Giới hạn |
|---|---|---|---|
| max_rounds | int | 3 | 1–10 |
| max_players | int | 5 | 2–8 |
| buzzer_seconds | int | 5 | 3–10 |
| countdown_seconds | int | 3 | 2–5 |
| performance_seconds | int | 60 | 30–180 |
| min_performance_seconds | int | 15 | 5–(performance_seconds − 5) |
| evaluation_seconds | int | 15 | 10–30 |
| next_phase_delay_seconds | int | 3 | 1–10 |
| end_game_delay_seconds | int | 5 | 3–15 |
| success_score | int | 70 | 50–100 |
| lyrics_weight | double | 0.4 | 0.1–0.9 |
| updated_at | timestamptz | now() | — |
| updated_by | varchar(64) | 'system' | — |

## API contract

`GET /api/admin/game-config` (admin session, cookie)
- 200: toàn bộ trường trên + `defaults` (bộ mặc định) + `limits` (min/max từng trường) để UI hiển thị.
- 401: chưa đăng nhập.

`PUT /api/admin/game-config`
- Body: đủ 11 trường số.
- 200: cấu hình sau khi lưu.
- 400 `INVALID_GAME_CONFIG`: thiếu trường, sai kiểu, ngoài giới hạn, hoặc `min_performance_seconds > performance_seconds − 5`.
- 401: chưa đăng nhập.

`POST /api/admin/game-config/reset`
- 200: cấu hình mặc định sau khi ghi lại.
- 401: chưa đăng nhập.

Lỗi dùng envelope hiện có của `AppException` (`code`, `message`).

## Luồng dữ liệu

1. Admin lưu cấu hình → `GameConfigService` validate + ghi DB + audit.
2. `RoomService.createRoom` gọi `GameConfigService.current()` và gắn `GameSettings` vào `Room`.
3. `RoomJoinResponse` trả `settings` cho FE; `RoomView` dùng `settings.maxPlayers`.
4. `GameService` đọc settings từ room cho mọi hẹn giờ, số vòng và ngưỡng điểm.
5. FE dùng settings nhận lúc vào phòng; nếu thiếu thì fallback bộ mặc định trong `constants/game.ts`.

## Frontend

- Tab mới "Cấu hình game" trong `AdminPage`.
- Form 3 nhóm: Trận đấu (số vòng, số người), Thời gian từng pha (7 mốc), Chấm điểm (điểm đạt, trọng số lời).
- Mỗi ô có `min`/`max`/`step`, hint giới hạn, lỗi cạnh ô; nút Lưu bị mờ khi đang gửi; nút Khôi phục mặc định có xác nhận.
- Trạng thái: loading (dòng thông báo), error (thông báo + thử lại), success (banner).
- Cảnh báo: "Áp dụng cho phòng tạo mới; phòng đang chơi giữ cấu hình cũ."

## Bảo mật

- Endpoint nằm dưới `/api/admin/**`, dùng session admin hiện có.
- Validate lại toàn bộ phía server; không tin FE.
- Audit `game_config.update` / `game_config.reset` gồm actor, IP, các trường đổi.
- Không có secret trong cấu hình; không lộ thông tin nội bộ cho người chơi ngoài các số cần hiển thị.

## Decision log

| Quyết định | Phương án khác | Lý do |
|---|---|---|
| Một bảng, một dòng | Key-value từng dòng | Ít code, kiểu dữ liệu rõ, dễ validate chéo |
| Snapshot theo phòng lúc tạo | Áp dụng ngay / theo vòng | Giữ công bằng trong một ván, tránh đồng hồ lệch |
| Reject giá trị ngoài giới hạn | Clamp im lặng | Admin biết mình nhập sai thay vì bị sửa ngầm |
| Trả settings kèm join response | API riêng cho FE | Một vòng gọi, không thêm request mỗi phòng |
| Không cho sửa listenDuration | Cấu hình chung ghi đè | Người dùng chốt: thời lượng phát thuộc về từng bài |

## Kiểm thử

- BE: `GameConfigServiceTest` (mặc định, biên trên/dưới, validate chéo, fallback), `AdminGameConfigApiTest` (401, GET, PUT hợp lệ, PUT sai, reset).
- BE: cập nhật `GameServiceTest` cho chữ ký mới và kiểm tra timer/số vòng lấy từ room settings.
- FE: `PerformancePanel` nhận thời gian từ room settings; đã kiểm tra thủ công luồng admin (validate, lưu, reset) trên trình duyệt.
