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
        <Modal title="Ủng hộ & Vé Phòng VIP" icon="crown" onClose={onClose}>
            <div className="kb-guest-gate">
                <div className="kb-guest-gate__hero">
                    <span className="kb-guest-gate__emoji" aria-hidden="true">🎟️✨</span>
                    <h3>Cần tài khoản để nhận MicXu &amp; Vé VIP</h3>
                    <p>
                        MicXu và Vé Phòng VIP được gắn thẳng vào tài khoản để không lo mất mã.
                    </p>
                </div>

                <div className="kb-guest-gate__choices">
                    <button
                        type="button"
                        className="pbtn pbtn--primary pbtn--block kb-guest-gate__cta"
                        onClick={onRegisterNow}
                    >
                        <PixelIcon name="sparkles" size={16} />
                        🚀 Đăng ký / Đăng nhập ngay
                    </button>

                    <button
                        type="button"
                        className="pbtn pbtn--secondary pbtn--block"
                        onClick={onDonateDevAnyway}
                    >
                        💝 Ủng hộ duy trì server (không cần tài khoản)
                    </button>
                </div>
            </div>
        </Modal>
    );
}
