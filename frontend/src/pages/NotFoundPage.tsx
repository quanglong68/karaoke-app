import { useNavigate } from "react-router-dom";
import Mascot from "../components/ui/Mascot";
import PixelIcon from "../components/ui/PixelIcon";

export default function NotFoundPage() {
    const navigate = useNavigate();

    return (
        <main className="lobby-page">
            <div className="lobby-stack" style={{ maxWidth: 520 }}>
                <section className="lobby-card" aria-label="Không tìm thấy trang">
                    <div className="p-window-bar">
                        <span className="p-window-dots" aria-hidden="true">
                            <i /><i /><i />
                        </span>
                        <span className="p-window-title pixel-label">404-not-found.exe</span>
                        <span className="p-window-title pixel-label">karaoke battle</span>
                    </div>
                    <div className="lobby-card-body lobby-card-body--centered" style={{ textAlign: "center", gap: 14 }}>
                        <Mascot size={92} pokeable={false} />
                        <h1 className="lobby-title" style={{ margin: 0 }}>404 · Lạc đường rồi!</h1>
                        <p className="p-muted" style={{ margin: 0, maxWidth: 380 }}>
                            Đường dẫn bạn truy cập không tồn tại hoặc phòng hát đã đóng. Quay về sảnh chính để tạo phòng mới hoặc hát Solo nhé!
                        </p>
                        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", marginTop: 6 }}>
                            <button
                                type="button"
                                className="pbtn pbtn--primary"
                                onClick={() => navigate("/", { replace: true })}
                            >
                                <PixelIcon name="home" size={16} />
                                Về sảnh chính
                            </button>
                            <button
                                type="button"
                                className="pbtn pbtn--secondary"
                                onClick={() => navigate("/solo")}
                            >
                                <PixelIcon name="mic" size={16} />
                                Thử thách Solo
                            </button>
                        </div>
                    </div>
                </section>
            </div>
        </main>
    );
}
