-- Script SQL an toàn (chạy trong transaction, lọc chính xác theo mã đơn / mã pass)
-- dùng để kiểm tra và xóa các bản ghi donate test nội bộ trên PostgreSQL production.
BEGIN;

SELECT order_code, payer_name, amount_vnd, status, message
FROM payment_orders
WHERE order_code IN ('KRKDONMYWZ9Z', 'KRKDONHH3XJW', 'KRKPASSS8LWES');

SELECT pass_code, owner_name, amount_vnd, message
FROM supporter_passes
WHERE pass_code IN ('CWVQLJ', '2V7G7X');

DELETE FROM payment_orders
WHERE order_code IN ('KRKDONMYWZ9Z', 'KRKDONHH3XJW', 'KRKPASSS8LWES');

DELETE FROM supporter_passes
WHERE pass_code IN ('CWVQLJ', '2V7G7X');

COMMIT;
