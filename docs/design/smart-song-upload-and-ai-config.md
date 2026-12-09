# Thêm bài hát thông minh & Quản trị AI (Gemini Key–Model Rotation)

## 1. Tóm tắt hiểu biết

- **Mục tiêu:** Nâng cấp luồng "Thêm bài hát" trong trang Quản trị (`/admin`) từ quy trình 4 bước thủ công rời rạc bên ngoài (tải MV, cắt clip mồi bằng phần mềm ngoài, tách giọng hát bằng web ngoài, tự dò/gõ lời) thành một luồng duy nhất ngay trên Web, đồng thời bổ sung hệ thống quản trị đa API Key & Model Google Gemini học theo chuẩn của `sam-projectNeweast`.
- **Đối tượng sử dụng:** Quản trị viên (`ROLE_ADMIN`).
- **Trải nghiệm cốt lõi:**
  1. Dán **link YouTube** hoặc chọn **1 file video nguyên bài** từ máy tính (tự động gợi ý tên bài hát sạch).
  2. Kéo chọn trực quan **Khung 1 (Đoạn nghe mồi)** và **Khung 2 (Đoạn người chơi hát tiếp)** ngay trên trình phát Web.
  3. Bấm **Phân tích tự động**: Server tự cắt clip mồi (`FFmpeg`), tự tách giọng ca sĩ sạch nhạc nền bằng lõi UVR nhẹ (`Kim_Vocal_2.onnx` qua `onnxruntime`) rồi chạy nguyên bản `librosa.pyin` lấy `pitchContour`, và tự động bóc lời bài hát (ưu tiên phụ đề chính thức có sẵn mốc giây, dự phòng dùng Google Gemini nghe trực tiếp đoạn âm thanh `Khung 2`).
  4. Admin xem thử clip mồi, **nghe thử giọng ca sĩ vừa tách**, kiểm tra/sửa lời hát nếu muốn rồi bấm **Lưu vào thư viện** để đẩy lên Cloudinary và lưu DB.
- **Bảo toàn hệ thống hiện tại:** Giữ nguyên 100% thuật toán chấm điểm (`PerformanceScorer.java`), cấu trúc bảng `songs` / `song_pitch_contours`, luồng chơi game trực tuyến, và giữ tùy chọn tải 2 file kiểu cũ / ghi đè file vocal riêng khi cần.
- **Ngoài phạm vi (Non-Goals):**
  - Không thay đổi công thức chấm điểm cao độ DTW hay chấm lời Levenshtein trong phòng hát.
  - Không cày tải tự động hàng loạt playlist không qua bước Admin chọn khúc cắt và duyệt kết quả.

---

## 2. Giả định & Yêu cầu phi chức năng (NFRs)

- **Hiệu năng & Tài nguyên:**
  - Video nguồn giới hạn `<= 200MB`, thời lượng `<= 15 phút` (`yt-dlp` ưu tiên định dạng mp4 `<= 720p`).
  - `Khung 1` giới hạn `3s – 120s`; `Khung 2` giới hạn `5s – 90s`. Quá trình tách giọng UVR ONNX + đo pitch + gọi Gemini chép lời chạy trong tiến trình con ngắn hạn (~8–20s trên CPU) rồi thoát ngay, trả lại 100% RAM cho hệ thống.
  - Duy trì khóa `Semaphore(1)` cho tác vụ phân tích/tải bài hát để không ảnh hưởng hiệu năng các phòng đang chơi.
- **Lưu trữ & Dọn rác:**
  - Mỗi phiên nháp lưu trong thư mục tạm `karaoke-draft-<draftId>`, tự xóa ngay khi `commit`, `DELETE`, hoặc quá hạn **30 phút** không tương tác (quét dọn mỗi 10 phút và khi khởi động).
  - Chỉ đẩy lên Cloudinary đoạn clip mồi ngắn đã cắt (`Khung 1`) và file vocal sạch đã tách (`Khung 2`).
- **Bảo mật:**
  - Toàn bộ API đặt dưới `/api/admin/**`, bắt buộc phiên đăng nhập Admin (`HttpOnly` cookie) + CSRF header `X-Requested-With: XMLHttpRequest` cho mọi thao tác ghi + ghi `AuditLogger`.
  - Gemini API Key lưu DB được mã hóa `AES-256-GCM` bằng khóa chủ `AI_CRYPTO_KEY`; API trả về FE chỉ hiển thị `keyMasked` (`AIza••••xxxx`).
  - Chỉ chấp nhận URL `youtube.com` / `youtu.be` hợp lệ với `videoId` đúng 11 ký tự (`[A-Za-z0-9_-]{11}`); mọi lệnh gọi `yt-dlp`, `ffmpeg`, `python` đi qua mảng đối số `ProcessBuilder`, không ghép chuỗi shell.
- **Độ tin cậy (Graceful Degradation):**
  - Nếu chưa cấu hình Gemini Key hoặc tất cả cặp `(Key, Model)` hết hạn mức, bước cắt video và tách giọng đo nốt vẫn hoàn tất bình thường kèm cảnh báo `lyricsWarning` để Admin tự nhập lời.

---

## 3. Data Model & Cấu hình

### Migration `V4__admin_ai_config.sql`

Bảng `ai_api_keys`:

| Cột | Kiểu | Mặc định | Ràng buộc |
|---|---|---|---|
| `id` | `bigserial` | PK | — |
| `label` | `varchar(100)` | `null` | — |
| `key_encrypted` | `text` | — | `not null` (AES-256-GCM Base64) |
| `key_masked` | `varchar(24)` | — | `not null` |
| `key_fingerprint` | `varchar(64)` | — | `not null`, `unique` (SHA-256 hex) |
| `is_active` | `boolean` | `true` | `not null` |
| `priority` | `integer` | `100` | `0..10000` |
| `fail_count` | `integer` | `0` | `not null` |
| `last_test_at` | `timestamptz` | `null` | — |
| `last_test_status` | `varchar(20)` | `'NEVER'` | `'NEVER' \| 'OK' \| 'FAIL'` |
| `last_test_message` | `varchar(500)` | `null` | — |
| `created_at` | `timestamptz` | `now()` | `not null` |
| `updated_at` | `timestamptz` | `now()` | `not null` |

Bảng `ai_models`:

| Cột | Kiểu | Mặc định | Ràng buộc |
|---|---|---|---|
| `id` | `bigserial` | PK | — |
| `model_name` | `varchar(120)` | — | `not null`, `unique` |
| `display_name` | `varchar(120)` | `null` | — |
| `is_active` | `boolean` | `true` | `not null` |
| `priority` | `integer` | `100` | `0..10000` |
| `last_test_at` | `timestamptz` | `null` | — |
| `last_test_status` | `varchar(20)` | `'NEVER'` | `'NEVER' \| 'OK' \| 'FAIL'` |
| `last_test_message` | `varchar(500)` | `null` | — |
| `created_at` | `timestamptz` | `now()` | `not null` |
| `updated_at` | `timestamptz` | `now()` | `not null` |

Seed mặc định trong `ai_models`: `gemini-2.5-flash` (10), `gemini-3.8-flash` (20), `gemini-3.6-flash` (30), `gemini-3.5-flash-lite` (40), `gemini-4-hydrogen` (50).

### Biến môi trường & Hạ tầng

- `AI_CRYPTO_KEY`: khóa chủ mã hóa AES-256-GCM (profile `dev` có giá trị mặc định phục vụ chạy local; profile `prod` cấu hình qua `.env.prod`).
- `GEMINI_API_KEY` (CSV tùy chọn), `GEMINI_MODEL` (CSV tùy chọn): fallback khi bảng DB chưa có bản ghi active.
- `YTDLP_COMMAND` (mặc định `yt-dlp`), `FFMPEG_COMMAND` (mặc định `ffmpeg`), `UVR_MODEL_PATH` (mặc định `models/Kim_Vocal_2.onnx`).
- `backend/requirements.txt` & `backend/Dockerfile`: cài thêm `onnxruntime` và `yt-dlp`, chuẩn bị sẵn thư mục cache model `Kim_Vocal_2.onnx`.

---

## 4. API Contract

Tất cả endpoint thuộc `/api/admin/**` dùng cookie phiên Admin + header `X-Requested-With: XMLHttpRequest` (cho `POST/PUT/DELETE`). Lỗi trả `{"code": "<CODE>", "message": "<Thông điệp tiếng Việt>"}`.

### 4.1. Quản trị AI (`/api/admin/ai`)

- `GET /api/admin/ai/runtime` → `200`: `{ cryptoConfigured, envFallbackKeyMasked, envFallbackModel, activeDbKeys, activeDbModels }`
- `GET /api/admin/ai/keys` → `200`: `AiKeyItem[]`
- `POST /api/admin/ai/keys` (`{ label?, apiKey, priority?, active? }`) → `200`: `AiKeyItem` (`400 INVALID_AI_CONFIG`, `409 DUPLICATE_AI_KEY`, `503 AI_CRYPTO_NOT_CONFIGURED`)
- `PUT /api/admin/ai/keys/{id}` (`{ label?, priority?, active? }`) → `200`: `AiKeyItem` (`404 AI_KEY_NOT_FOUND`)
- `DELETE /api/admin/ai/keys/{id}` → `204` (`404 AI_KEY_NOT_FOUND`)
- `POST /api/admin/ai/keys/{id}/test` (`{ modelName? }`) → `200`: `AiTestResult { ok, statusCode, latencyMs, modelUsed, message }`
- `POST /api/admin/ai/keys/test-draft` (`{ apiKey, modelName? }`) → `200`: `AiTestResult`
- `GET /api/admin/ai/models` → `200`: `AiModelItem[]`
- `POST /api/admin/ai/models` (`{ modelName, displayName?, priority?, active? }`) → `200`: `AiModelItem` (`400 INVALID_AI_CONFIG`, `409 DUPLICATE_AI_MODEL`)
- `PUT /api/admin/ai/models/{id}` (`{ displayName?, priority?, active? }`) → `200`: `AiModelItem` (`404 AI_MODEL_NOT_FOUND`)
- `DELETE /api/admin/ai/models/{id}` → `204` (`404 AI_MODEL_NOT_FOUND`)
- `POST /api/admin/ai/models/{id}/test` (`{ keyId? }`) → `200`: `AiTestResult`
- `POST /api/admin/ai/models/test-draft` (`{ modelName, keyId? }`) → `200`: `AiTestResult`
- `POST /api/admin/ai/models/test-batch` (`{ modelIds?, keyId? }`) → `200`: `{ total, passed, failed, items }`

### 4.2. Nháp Thêm Bài Hát Thông Minh (`/api/admin/song-drafts`)

- `POST /api/admin/song-drafts/youtube`
  - Body JSON: `{ url: string, requestId?: string }`
  - `200`: `{ draftId, suggestedTitle, totalDuration, hasOfficialSubtitles, sourceStreamUrl }`
  - Lỗi: `400 INVALID_YOUTUBE_URL`, `409 UPLOAD_BUSY` / `UPLOAD_CANCELLED`, `422 YOUTUBE_DOWNLOAD_FAILED`, `429 RATE_LIMITED`.
- `POST /api/admin/song-drafts/upload-source`
  - Multipart: `sourceVideo` (`<= 200MB`, `.mp4/.webm/.mov/.m4v`), `requestId?`
  - `200`: `{ draftId, suggestedTitle, totalDuration, hasOfficialSubtitles: false, sourceStreamUrl }`
  - Lỗi: `400 INVALID_UPLOAD`, `413 FILE_TOO_LARGE`.
- `POST /api/admin/song-drafts/{draftId}/analyze`
  - Multipart: `listenStart`, `listenEnd`, `singStart`, `singEnd`, `titleHint?`, `vocalOverrideFile?`, `requestId?`
  - `200`: `{ draftId, listenDuration, singDuration, pitchSampleCount, lyrics, lyricsSource, lyricsWarning, listenClipUrl, vocalPreviewUrl }`
  - Lỗi: `400 INVALID_SEGMENT_RANGE`, `404 DRAFT_NOT_FOUND`, `409 UPLOAD_BUSY` / `UPLOAD_CANCELLED`, `500 EXTRACT_TIMEOUT` / `UPLOAD_FAILED`.
- `GET /api/admin/song-drafts/{draftId}/media/{kind}` (`kind`: `source` | `listen-clip` | `vocal-preview`, hỗ trợ `Range` / `206 Partial Content`).
- `POST /api/admin/song-drafts/{draftId}/commit`
  - Body JSON: `{ title: string, lyrics: string, requestId?: string }`
  - `200`: `{ id, title }`
  - Lỗi: `400 INVALID_UPLOAD`, `404 DRAFT_NOT_FOUND`, `503 CLOUDINARY_NOT_CONFIGURED`.
- `POST /api/admin/song-drafts/cancel?requestId=...` → `202`
- `DELETE /api/admin/song-drafts/{draftId}` → `204`

---

## 5. Luồng Giao diện Frontend

- **`AdminPage.tsx`:** Mở rộng thành 4 tab (`Thêm bài hát`, `Quản lý bài hát`, `Cấu hình game`, `Cấu hình AI`).
- **`AdminAiConfigPanel.tsx`:**
  - Hiển thị thẻ trạng thái Runtime, giải thích ngắn quy tắc xoay vòng ưu tiên + cooldown.
  - Bảng API Keys và Bảng AI Models đủ 4 trạng thái (`loading`, `empty`, `error` kèm nút Thử lại, `success`), Modal Thêm/Sửa có nút **Test nháp**, đổi thứ tự ưu tiên **Lên/Xuống**, bật/tắt nhanh, **Test từng dòng** & **Test hàng loạt model**.
- **`AdminUploadPanel.tsx`:**
  - Chế độ mặc định **Trích xuất thông minh** (chuyển đổi `Link YouTube` | `File Video từ máy`) + mục thu gọn **Tải lên 2 file thủ công kiểu cũ**.
  - Bộ chọn thời gian 2 khúc (`Khung 1: Đoạn nghe mồi`, `Khung 2: Đoạn người chơi hát`) gắn trực tiếp với trình phát video xem trước, có nút lấy giây hiện tại, tự nối đuôi và nghe thử từng khúc.
  - Sau khi bấm **Phân tích tự động** (có nút Hủy ngang): hiển thị trình xem clip mồi đã cắt, trình nghe thử giọng ca sĩ UVR đã tách (kèm số mẫu pitch), ô chỉnh sửa Tên bài & Lời bài hát (kèm cảnh báo mềm nếu cần nhập tay lời), và nút **Lưu vào thư viện**.

---

## 6. Nhật ký quyết định (Decision Log)

| Quyết định | Phương án thay thế đã xét | Lý do chọn |
|---|---|---|
| Đầu vào hỗ trợ cả Link YouTube lẫn 1 File Video nguyên bài | Chỉ hỗ trợ file máy tính / Chỉ hỗ trợ clip cắt sẵn | Tiết kiệm tối đa thao tác tải/cắt bên ngoài cho Admin nhưng vẫn có đường lùi upload file nếu YouTube chặn mạng |
| Tách giọng bằng UVR `Kim_Vocal_2.onnx` + `onnxruntime` (~100MB) rồi đưa vào `extract.py` hiện tại | Lọc dải tần DSP đơn giản / Cài PyTorch Demucs ~2GB | Bảo toàn 100% độ chính xác của bộ chấm điểm `PerformanceScorer.java` đã tinh chỉnh mà không làm phình Docker/RAM máy chủ |
| Lấy lời kết hợp Phụ đề chính thức + Google Gemini nghe trực tiếp đoạn âm thanh `Khung 2` | Chỉ tra lời có sẵn trên mạng / Cài Whisper local tốn ~1GB RAM | Hoạt động tốt cho cả video tự upload không có phụ đề, bản cover/TikTok mà không tốn RAM máy chủ |
| Học nguyên kiến trúc quản trị Key–Model & Xoay vòng từ `sam-projectNeweast` | Lưu cố định 1 key trong `.env` | Cho phép nhập nhiều key miễn phí xoay vòng tự động khi dính `429`, đổi/thêm model mới và test kết nối ngay trên Web |
| Kiến trúc "Bản nháp tạm 3 bước" (`Draft -> Analyze/Preview -> Commit`) | Bấm 1 nút đẩy thẳng lên Cloudinary | Cho phép Admin nghe kiểm chứng giọng ca sĩ vừa tách và chỉnh lời/mốc giây thoải mái mà không xả file rác lên Cloudinary |

---

## 7. Chiến lược kiểm thử

- **Backend (`mvnw.cmd test`):**
  - `AiCryptoServiceTest`, `AiHealthTrackerTest`, `GeminiClientRotationTest` (mã hóa AES-GCM, xoay vòng cùng priority, cooldown `429`/`401`, retry `503`, skip `404`/`400`, gửi audio `inlineData`).
  - `AdminAiConfigApiTest` (401 khi chưa đăng nhập, CRUD keys/models, chống trùng fingerprint/modelName, test kết nối).
  - `SmartSongDraftApiTest` & `YoutubeUrlValidatorTest` (chống URL độc hại, kiểm tra giới hạn khung giây, lifecycle nháp và dọn rác).
- **Frontend (`npm test`, `npm run lint`, `npm run build`):**
  - Unit test helper `adminAiUtils.test.ts` (đổi thứ tự ưu tiên, validate tên model/key) & `songSegmentUtils.test.ts` (làm sạch tên bài, tính toán và ràng buộc 2 khung thời gian).
  - Component test cho `AdminAiConfigPanel.test.tsx` và `AdminUploadPanel.test.tsx` (các trạng thái loading/empty/error/success và luồng thao tác).
