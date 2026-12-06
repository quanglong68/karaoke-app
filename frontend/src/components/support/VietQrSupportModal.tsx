import { useEffect, useState } from "react";
import { supportService } from "../../services/supportService";
import type { SupportOrder } from "../../types/room";
import { storage } from "../../utils/storage";
import PixelIcon from "../ui/PixelIcon";
import Modal from "../ui/Modal";

interface VietQrSupportModalProps {
    open: boolean;
    initialMode: "PARTY_PASS" | "TIP";
    defaultPayerName: string;
    roomId?: string | null;
    onClose: () => void;
    onPassActivated: (passCode: string, passType: string, expiresAt: string | null) => void;
}

const TIP_AMOUNTS = [
    { value: 10000, label: "10.000đ · Gói mì tôm trứng" },
    { value: 20000, label: "20.000đ · Mì 2 vắt + xúc xích" },
];

export default function VietQrSupportModal({
    open,
    initialMode,
    defaultPayerName,
    roomId,
    onClose,
    onPassActivated,
}: VietQrSupportModalProps) {
    const [orderType, setOrderType] = useState<"PARTY_PASS" | "TIP">(initialMode);
    const [tipAmount, setTipAmount] = useState<number>(10000);
    const [payerName, setPayerName] = useState(defaultPayerName || "");
    const [message, setMessage] = useState("");
    const [creating, setCreating] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const [order, setOrder] = useState<SupportOrder | null>(null);
    const [copiedCode, setCopiedCode] = useState(false);
    const [copiedOrderCode, setCopiedOrderCode] = useState(false);
    const [remainingSec, setRemainingSec] = useState<number | null>(null);

    useEffect(() => {
        if (!open || !order || order.status !== "PENDING" || !order.expiresAt) {
            setRemainingSec(null);
            return;
        }
        const updateRemaining = () => {
            const diffMs = new Date(order.expiresAt).getTime() - Date.now();
            setRemainingSec(Math.max(0, Math.ceil(diffMs / 1000)));
        };
        updateRemaining();
        const timer = window.setInterval(updateRemaining, 1000);
        return () => window.clearInterval(timer);
    }, [open, order]);

    useEffect(() => {
        if (!open || !order || order.status !== "PENDING") return;
        const interval = window.setInterval(() => {
            supportService
                .getOrderStatus(order.orderCode)
                .then((updated) => {
                    setOrder(updated);
                    if (updated.status === "PAID" && updated.passCode && updated.passType) {
                        storage.setPassCode(updated.passCode);
                        storage.setPassType(updated.passType);
                        if (updated.passExpiresAt) {
                            storage.setPassExpiresAt(updated.passExpiresAt);
                        }
                        onPassActivated(updated.passCode, updated.passType, updated.passExpiresAt);
                    }
                })
                .catch(() => undefined);
        }, 2500);
        return () => window.clearInterval(interval);
    }, [open, order, onPassActivated]);

    if (!open) return null;

    const handleCreateOrder = async () => {
        if (creating) return;
        const safeName = payerName.trim() || defaultPayerName.trim();
        if (!safeName) {
            setErrorMsg("Bạn nhập tên để tụi mình gắn Vương miện vinh danh nha!");
            return;
        }
        setCreating(true);
        setErrorMsg("");
        try {
            const created = await supportService.createOrder({
                orderType,
                amountVnd: orderType === "TIP" ? tipAmount : 3000,
                payerName: safeName,
                message: message.trim() || null,
                roomId: roomId || null,
            });
            setOrder(created);
        } catch {
            setErrorMsg("Chưa tạo được mã VietQR lúc này. Bạn thử bấm lại nhé!");
        } finally {
            setCreating(false);
        }
    };

    const handleCopyPass = async () => {
        if (!order?.passCode) return;
        try {
            await navigator.clipboard.writeText(order.passCode);
            setCopiedCode(true);
            window.setTimeout(() => setCopiedCode(false), 2000);
        } catch {
            setCopiedCode(false);
        }
    };

    const handleResetAndClose = () => {
        setOrder(null);
        setErrorMsg("");
        onClose();
    };

    return (
        <Modal
            title="Quầy tiếp tế sinh viên đỗ nghèo khỉ"
            icon="crown"
            onClose={handleResetAndClose}
        >
            <div className="kb-qr-body">
                <h2 id="vietqr-support-title" className="modal-title">
                    {order?.status === "PAID"
                        ? "🎉 Tinh tinh! Chủ quán nhận được mì tôm rồi!"
                        : "Quét VietQR 5 giây · Tự động mở quyền lợi"}
                </h2>

                    {!order && (
                        <div className="kb-qr-form">
                            <div className="kb-qr-tabs" role="tablist" aria-label="Chọn gói ủng hộ">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={orderType === "PARTY_PASS"}
                                    className={`pbtn pbtn--sm ${orderType === "PARTY_PASS" ? "pbtn--primary" : "pbtn--ghost"}`}
                                    onClick={() => setOrderType("PARTY_PASS")}
                                >
                                    <PixelIcon name="users" size={14} />
                                    Vé Chủ Phòng 3k (32h)
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={orderType === "TIP"}
                                    className={`pbtn pbtn--sm ${orderType === "TIP" ? "pbtn--primary" : "pbtn--ghost"}`}
                                    onClick={() => setOrderType("TIP")}
                                >
                                    <PixelIcon name="heart" size={14} />
                                    Tiếp tế Mì Tôm 10k–20k
                                </button>
                            </div>

                            {orderType === "PARTY_PASS" ? (
                                <div className="kb-perk-card">
                                    <strong>Vé Chủ Phòng Đại Tiệc · 3.000đ / 32 tiếng</strong>
                                    <p className="p-tiny">
                                        Phòng thường tối đa 4 người — có Vé mở rộng lên tối đa <strong>8 người</strong>,
                                        tự chỉnh số vòng &amp; giây đập nút suốt 32 tiếng (đã cộng bù giờ server nghỉ đêm).
                                    </p>
                                </div>
                            ) : (
                                <div className="kb-perk-card">
                                    <strong>Cứu đói con sinh viên · Vương miện 30 ngày</strong>
                                    <div className="kb-tip-choices">
                                        {TIP_AMOUNTS.map((item) => (
                                            <button
                                                key={item.value}
                                                type="button"
                                                className={`pbtn pbtn--sm ${
                                                    tipAmount === item.value ? "pbtn--secondary" : "pbtn--ghost"
                                                }`}
                                                onClick={() => setTipAmount(item.value)}
                                            >
                                                {item.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <label className="p-label" htmlFor="qr-payer-name">
                                Tên hiển thị vinh danh
                            </label>
                            <input
                                id="qr-payer-name"
                                className="p-input"
                                type="text"
                                maxLength={32}
                                placeholder="Ví dụ: Mạnh Thường Quân KTX"
                                value={payerName}
                                onChange={(e) => setPayerName(e.target.value)}
                            />

                            <label className="p-label" htmlFor="qr-payer-msg">
                                Lời nhắn dễ thương (tuỳ chọn)
                            </label>
                            <input
                                id="qr-payer-msg"
                                className="p-input"
                                type="text"
                                maxLength={120}
                                placeholder="Ví dụ: Chúc chủ server qua môn không rớt!"
                                value={message}
                                onChange={(e) => setMessage(e.target.value)}
                            />

                            {errorMsg && (
                                <p className="kb-inline-error" role="alert">
                                    <PixelIcon name="warning" size={14} /> {errorMsg}
                                </p>
                            )}

                            <button
                                type="button"
                                className="pbtn pbtn--primary pbtn--block"
                                disabled={creating}
                                onClick={() => void handleCreateOrder()}
                            >
                                <PixelIcon name="sparkles" size={16} />
                                {creating
                                    ? "Đang tạo mã VietQR..."
                                    : `Lấy mã VietQR (${(orderType === "PARTY_PASS" ? 3000 : tipAmount).toLocaleString("vi-VN")}đ)`}
                            </button>
                        </div>
                    )}

                    {order && order.status === "PENDING" && (
                        <div className="kb-qr-scan">
                            <img
                                src={order.qrUrl}
                                alt={`Mã VietQR thanh toán ${order.amountVnd.toLocaleString("vi-VN")}đ`}
                                width={230}
                                height={230}
                                className="kb-qr-img"
                            />
                            <div className="kb-qr-meta">
                                <p>
                                    <strong>Ngân hàng:</strong> {order.bankName} · {order.accountNumber}
                                </p>
                                <p>
                                    <strong>Chủ TK:</strong> {order.accountName}
                                </p>
                                <p>
                                    <strong>Số tiền:</strong> {order.amountVnd.toLocaleString("vi-VN")}đ
                                </p>
                                <p>
                                    <strong>Nội dung CK:</strong>{" "}
                                    <code className="kb-code-pill">{order.orderCode}</code>{" "}
                                    <button
                                        type="button"
                                        className="pbtn pbtn--ghost pbtn--sm"
                                        onClick={() => {
                                            void navigator.clipboard?.writeText(order.orderCode).then(() => {
                                                setCopiedOrderCode(true);
                                                window.setTimeout(() => setCopiedOrderCode(false), 1800);
                                            });
                                        }}
                                    >
                                        {copiedOrderCode ? "Đã chép" : "Sao chép"}
                                    </button>
                                </p>
                                <p>
                                    <strong>Thời hạn QR:</strong> Hiệu lực 20 phút
                                    {remainingSec !== null && (
                                        <>
                                            {" "}
                                            (còn {String(Math.floor(remainingSec / 60)).padStart(2, "0")}:
                                            {String(remainingSec % 60).padStart(2, "0")})
                                        </>
                                    )}
                                </p>
                            </div>
                            <p className="p-tiny p-muted" aria-live="polite">
                                <PixelIcon name="clock" size={13} /> Hệ thống đang tự động kiểm tra chuyển khoản...
                            </p>
                        </div>
                    )}

                    {order && order.status === "PAID" && (
                        <div className="kb-qr-celebrate">
                            <div className="kb-pixel-confetti" aria-hidden="true">
                                ★ 👑 ✨ 🍜 ★
                            </div>
                            <p>
                                Cảm ơn <strong>{order.payerName}</strong> đã cứu chủ quán qua cơn đói! Quyền lợi
                                đã tự kích hoạt trên trình duyệt này.
                            </p>
                            {order.passCode && (
                                <div className="kb-pass-reveal">
                                    <span>Mã Pass 6 ký tự của bạn:</span>
                                    <strong className="kb-pass-code">{order.passCode}</strong>
                                    <button
                                        type="button"
                                        className="pbtn pbtn--secondary pbtn--sm"
                                        onClick={() => void handleCopyPass()}
                                    >
                                        <PixelIcon name="link" size={13} />
                                        {copiedCode ? "Đã copy mã!" : "Copy mã dùng trên máy khác"}
                                    </button>
                                </div>
                            )}
                            <button
                                type="button"
                                className="pbtn pbtn--primary pbtn--block"
                                onClick={handleResetAndClose}
                            >
                                <PixelIcon name="check" size={15} />
                                Quay lại bung lụa thôi!
                            </button>
                        </div>
                    )}

                    {order && order.status === "EXPIRED" && (
                        <div className="kb-state-box kb-state-box--error">
                            <PixelIcon name="clock" size={24} />
                            <p>Mã QR này đã hết hạn chờ 20 phút.</p>
                            <button
                                type="button"
                                className="pbtn pbtn--secondary pbtn--sm"
                                onClick={() => setOrder(null)}
                            >
                                Tạo mã QR mới
                            </button>
                        </div>
                    )}
            </div>
        </Modal>
    );
}
