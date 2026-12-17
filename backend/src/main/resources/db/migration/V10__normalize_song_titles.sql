-- Chuẩn hóa tên 12 bài hát gốc (KB-P3-01): đồng nhất Title Case, bỏ dấu cách cuối S008,
-- và phân biệt 2 đoạn cắt của các bài trùng tiêu đề (S003/S004, S008/S009, S010/S011).
-- Idempotent & chỉ chạm đúng các bản ghi gốc chưa được Admin tùy chỉnh sang tên khác.

UPDATE songs
SET song_name = 'Ex Hate Me (Part 2)', updated_at = now()
WHERE id = 'S001' AND LOWER(TRIM(song_name)) IN ('ex hate me(part 2)', 'ex hate me (part 2)');

UPDATE songs
SET song_name = 'Không Buông', updated_at = now()
WHERE id = 'S002' AND LOWER(TRIM(song_name)) = 'không buông';

UPDATE songs
SET song_name = 'Trú Mưa Nơi Cầu Vồng (Đoạn 1)', updated_at = now()
WHERE id = 'S003' AND LOWER(TRIM(song_name)) IN ('trú mưa nơi cầu vồng 1', 'trú mưa nơi cầu vồng (đoạn 1)');

UPDATE songs
SET song_name = 'Trú Mưa Nơi Cầu Vồng (Đoạn 2)', updated_at = now()
WHERE id = 'S004' AND LOWER(TRIM(song_name)) IN ('trú mưa nơi cầu vồng 2', 'trú mưa nơi cầu vồng (đoạn 2)');

UPDATE songs
SET song_name = 'Nỗi Đau Giữa Hòa Bình', updated_at = now()
WHERE id = 'S005' AND LOWER(TRIM(song_name)) = 'nỗi đau giữa hòa bình';

UPDATE songs
SET song_name = 'Trước Khi Em Tồn Tại', updated_at = now()
WHERE id = 'S006' AND LOWER(TRIM(song_name)) = 'trước khi em tồn tại';

UPDATE songs
SET song_name = 'Mơ', updated_at = now()
WHERE id = 'S007' AND LOWER(TRIM(song_name)) = 'mơ';

UPDATE songs
SET song_name = 'Đâu Ai Dám Hứa (Đoạn 1)', updated_at = now()
WHERE id = 'S008' AND LOWER(TRIM(song_name)) IN ('đâu ai dám hứa', 'đâu ai dám hứa 1', 'đâu ai dám hứa (đoạn 1)');

UPDATE songs
SET song_name = 'Đâu Ai Dám Hứa (Đoạn 2)', updated_at = now()
WHERE id = 'S009' AND LOWER(TRIM(song_name)) IN ('đâu ai dám hứa 2', 'đâu ai dám hứa (đoạn 2)');

UPDATE songs
SET song_name = 'Anh Chưa Thương Em Đến Vậy Đâu (Đoạn 1)', updated_at = now()
WHERE id = 'S010' AND LOWER(TRIM(song_name)) IN ('anh chưa thương em đến vậy đâu', 'anh chưa thương em đến vậy đâu (đoạn 1)');

UPDATE songs
SET song_name = 'Anh Chưa Thương Em Đến Vậy Đâu (Đoạn 2)', updated_at = now()
WHERE id = 'S011' AND LOWER(TRIM(song_name)) IN ('anh chưa thương em đến vậy đâu', 'anh chưa thương em đến vậy đâu (đoạn 2)');

UPDATE songs
SET song_name = 'Thịnh Vượng Việt Nam Sáng Ngời', updated_at = now()
WHERE id = 'S012' AND LOWER(TRIM(song_name)) = 'thịnh vượng việt nam sáng ngời';
