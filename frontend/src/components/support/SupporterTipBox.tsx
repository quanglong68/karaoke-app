import { useEffect, useState } from "react";
import { supportService } from "../../services/supportService";
import type { SupportSummary } from "../../types/room";
import { storage } from "../../utils/storage";
import PixelIcon from "../ui/PixelIcon";
import VietQrSupportModal from "./VietQrSupportModal";

interface SupporterTipBoxProps {
    playerName: string;
    roomId?: string | null;
    compact?: boolean;
    onPassChanged?: (passCode: string, passType: string) => void;
}

export default function SupporterTipBox({
    playerName,
    roomId,
    compact = false,
    onPassChanged,
}: SupporterTipBoxProps) {
    const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
    const [summary, setSummary] = useState<SupportSummary | null>(null);
    const [reloadTick, setReloadTick] = useState(0);

    const [modalOpen, setModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState<"PARTY_PASS" | "TIP">("PARTY_PASS");

    const [activePassCode, setActivePassCode] = useState(() => storage.getPassCode());
    const [activePassType, setActivePassType] = useState(() => storage.getPassType());
    const [inputPass, setInputPass] = useState("");
    const [verifying, setVerifying] = useState(false);
    const [passStatusMsg, setPassStatusMsg] = useState("");

    useEffect(() => {
        let active = true;
        supportService
            .getSummary()
            .then((data) => {
                if (!active) return;
                setSummary(data);
                setStatus("ready");
            })
            .catch(() => {
                if (!active) return;
                setStatus("error");
            });
        return () => {
            active = false;
        };
    }, [reloadTick]);

    const handlePassActivated = (code: string, type: string) => {
        setActivePassCode(code);
        setActivePassType(type);
        setPassStatusMsg(`Đã kích hoạt mã ${code}!`);
        onPassChanged?.(code, type);
        setReloadTick((t) => t + 1);
    };

    const handleRestorePass = async () => {
        const clean = inputPass.trim().toUpperCase();
        if (clean.length < 4 || verifying) return;
        setVerifying(true);
        setPassStatusMsg("");
        try {
            const info = await supportService.verifyPassCode(clean);
            if (!info.valid) {
                setPassStatusMsg("Mã không hợp lệ hoặc đã hết hạn.");
                return;
            }
            storage.setPassCode(info.passCode);
            storage.setPassType(info.passType);
            if (info.expiresAt) storage.setPassExpiresAt(info.expiresAt);
            setActivePassCode(info.passCode);
            setActivePassType(info.passType);
            setInputPass("");
            setPassStatusMsg(`Đã nạp ${info.passType === "PARTY_PASS" ? "Vé Chủ Phòng 8 người" : "Vương miện Mì Tôm"}!`);
            onPassChanged?.(info.passCode, info.passType);
        } catch {
            setPassStatusMsg("Không tìm thấy mã Pass này.");
        } finally {
            setVerifying(false);
        }
    };

    const raised = summary?.monthlyRaisedVnd ?? 0;
    const goal = summary?.monthlyGoalVnd ?? 300000;
    const pct = Math.min(100, Math.round((raised / Math.max(1, goal)) * 100));

    return (
        <>
            <section
                className={`p-panel kb-support-box${compact ? " kb-support-box--compact" : ""}`}
                aria-label="Hũ mì tôm cứu đói sinh viên chủ server"
            >
                <div className="p-panel-head">
                    <PixelIcon name="crown" size={16} />
                    <span>Cứu Đói SV Đỗ Nghèo Khỉ</span>
                    {activePassCode && (
                        <span className="p-chip p-chip--mustard kb-active-pass-chip">
                            <PixelIcon name="key" size={12} />
                            {activePassType === "PARTY_PASS" ? "Vé 8 người · 32h" : "Vương miện"}: {activePassCode}
                        </span>
                    )}
                </div>

                <div className="p-panel-body kb-support-body">
                    <p className="kb-support-story">
                        Một SV đỗ nghèo khỉ tự code &amp; gồng server 😅 Nếu game của tớ đem lại tiếng cười thì cứu tớ{" "}
                        <strong>tô mì gói 3k</strong> — nhận ngay <strong>Vé Chủ Phòng 32 tiếng</strong> (mở phòng tối đa{" "}
                        <strong>8 người</strong> + chỉnh luật riêng)!
                    </p>

                    {status === "loading" && (
                        <div className="kb-progress-skeleton" aria-live="polite">
                            Đang đếm gói mì tôm tháng này...
                        </div>
                    )}

                    {status === "error" && (
                        <div className="kb-inline-error">
                            <span>Chưa lấy được số hũ mì tôm (server có thể đang ngủ).</span>
                            <button
                                type="button"
                                className="pbtn pbtn--ghost pbtn--sm"
                                onClick={() => {
                                    setStatus("loading");
                                    setReloadTick((t) => t + 1);
                                }}
                            >
                                <PixelIcon name="refresh" size={13} />
                                Tải lại
                            </button>
                        </div>
                    )}

                    {status === "ready" && summary && (
                        <div className="kb-jar-meter">
                            <div className="kb-jar-meter__labels">
                                <span>
                                    🍜 Tháng này gom được:{" "}
                                    <strong>
                                        {raised.toLocaleString("vi-VN")}đ / {goal.toLocaleString("vi-VN")}đ
                                    </strong>
                                </span>
                                <span>{pct}%</span>
                            </div>
                            <div
                                className="kb-jar-bar"
                                role="progressbar"
                                aria-valuenow={pct}
                                aria-valuemin={0}
                                aria-valuemax={100}
                            >
                                <div className="kb-jar-bar__fill" style={{ width: `${pct}%` }} />
                            </div>
                        </div>
                    )}

                    <div className="kb-support-actions">
                        <button
                            type="button"
                            className="pbtn pbtn--primary pbtn--sm"
                            onClick={() => {
                                setModalMode("PARTY_PASS");
                                setModalOpen(true);
                            }}
                        >
                            <PixelIcon name="users" size={14} />
                            Cứu tô mì 3.000đ · Mở Vé Chủ Phòng (32h)
                        </button>
                        <button
                            type="button"
                            className="pbtn pbtn--secondary pbtn--sm"
                            onClick={() => {
                                setModalMode("TIP");
                                setModalOpen(true);
                            }}
                        >
                            <PixelIcon name="heart" size={14} />
                            Tiếp tế Mì Tôm 10k–20k
                        </button>
                    </div>

                    {!compact && (
                        <div className="kb-restore-pass">
                            <label className="p-tiny" htmlFor="kb-pass-restore-input">
                                Đã có mã Pass 6 ký tự từ máy khác?
                            </label>
                            <div className="kb-restore-pass__row">
                                <input
                                    id="kb-pass-restore-input"
                                    className="p-input"
                                    type="text"
                                    maxLength={12}
                                    placeholder="Nhập mã (VD: AB12CD)"
                                    value={inputPass}
                                    onChange={(e) => setInputPass(e.target.value)}
                                />
                                <button
                                    type="button"
                                    className="pbtn pbtn--ghost pbtn--sm"
                                    disabled={verifying || inputPass.trim().length < 4}
                                    onClick={() => void handleRestorePass()}
                                >
                                    {verifying ? "Đang check..." : "Áp dụng"}
                                </button>
                            </div>
                            {passStatusMsg && <p className="p-tiny kb-pass-feedback">{passStatusMsg}</p>}
                        </div>
                    )}

                    {!compact && status === "ready" && summary && summary.recentSupporters.length > 0 && (
                        <div className="kb-supporter-feed">
                            <span className="p-tiny p-muted">Mạnh thường quân vừa cứu đói:</span>
                            <div className="kb-supporter-chips">
                                {summary.recentSupporters.slice(0, 5).map((item, idx) => (
                                    <span key={`${item.ownerName}-${idx}`} className="p-chip p-chip--sage">
                                        <PixelIcon name="crown" size={11} />
                                        {item.ownerName} ({Math.round(item.amountVnd / 1000)}k)
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </section>

            {modalOpen && (
                <VietQrSupportModal
                    key={`${modalMode}-${playerName}`}
                    open={modalOpen}
                    initialMode={modalMode}
                    defaultPayerName={playerName}
                    roomId={roomId}
                    onClose={() => setModalOpen(false)}
                    onPassActivated={(code, type) => handlePassActivated(code, type)}
                />
            )}
        </>
    );
}
