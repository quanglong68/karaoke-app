-- Dọn sạch đúng các bản ghi thanh toán test nội bộ trước khi công khai CV/Portfolio.
-- Khóa chặt bằng exact order_code / pass_code (idempotent, không ảnh hưởng giao dịch thật phát sinh sau này).
DELETE FROM payment_orders
WHERE order_code IN ('KRKDONMYWZ9Z', 'KRKDONHH3XJW', 'KRKPASSS8LWES');

DELETE FROM supporter_passes
WHERE pass_code IN ('CWVQLJ', '2V7G7X');
