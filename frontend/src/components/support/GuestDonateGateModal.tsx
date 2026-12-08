import Modal from "../ui/Modal";
import PixelIcon from "../ui/PixelIcon";

interface GuestDonateGateModalProps {
    open: boolean;
    onClose: () => void;
    onRegisterNow: () => void;
    onDonateDevAnyway: () => void;
}

export default function GuestDonateGateModal({
    open,
    onClose,
    onRegisterNow,
    onDonateDevAnyway,
}: GuestDonateGateModalProps) {
    if (!open) return null;

    return (
        <Modal title="Ủng hộ & Nhận Vé Phòng VIP" icon="crown" onClose={onClose}>
            <div className="kb-guest-gate">
                <div className="kb-guest-gate__hero">
                    <span className="kb-guest-gate__emoji" aria-hidden="true">🎟️✨</span>
                    <h3>Để nhận MicXu &amp; Vé Tạo Phòng VIP, bạn cần một tài khoản nhỏ!</h3>
                    <p>
                        Gắn trực tiếp <strong>MicXu</strong>, <strong>Vé Phòng VIP</strong> và <strong>Quà tặng</strong> vào
                        tài khoản giúp bạn không bao giờ sợ mất mã hay bị người khác xài ké.
                    </p>
                </div>

                <div className="kb-guest-gate__choices">
                    <button
                        type="button"
                        className="pbtn pbtn--primary pbtn--block kb-guest-gate__cta"
                        onClick={onRegisterNow}
                    >
                        <PixelIcon name="sparkles" size={16} />
                        🚀 Đăng ký / Đăng nhập ngay (10 giây · Nhận MicXu + Vé Phòng)
                    </button>

                    <button
                        type="button"
                        className="pbtn pbtn--secondary pbtn--block"
                        onClick={onDonateDevAnyway}
                    >
                        🥹 Bố thí cho Dev cute (không cần tài khoản / vé phòng)
                    </button>
                </div>

                <p className="p-tiny p-muted" style={{ textAlign: "center" }}>
                    Chọn "Bố thí cho Dev cute" vẫn được vinh danh trên Bảng Vàng Top Donate ngay nhé!
                </p>
            </div>
        </Modal>
    );
}
