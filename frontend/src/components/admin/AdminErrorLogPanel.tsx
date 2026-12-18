import React, { useCallback, useEffect, useState } from "react";
import PixelIcon from "../ui/PixelIcon";
import {
    adminService,
    getAdminErrorMessage,
    isUnauthorized,
    type RuntimeErrorLogItem,
    type RuntimeErrorStatus,
    type RuntimeErrorSummary,
} from "../../services/adminService";

interface AdminErrorLogPanelProps {
    onUnauthorized: () => void;
    onSummaryUpdated?: (openCount: number) => void;
}

const SOURCE_LABELS: Record<string, string> = {
    BACKEND_500: "Backend 500",
    FRONTEND_BOUNDARY: "Crash UI",
    FRONTEND_JS: "Frontend JS",
    FRONTEND_PROMISE: "Promise lỗi",
    FRONTEND_API_5XX: "API 5xx",
};

const STATUS_LABELS: Record<RuntimeErrorStatus, string> = {
    OPEN: "Đang mở",
    RESOLVED: "Đã xử lý",
    IGNORED: "Bỏ qua",
};

const AdminErrorLogPanel: React.FC<AdminErrorLogPanelProps> = ({ onUnauthorized, onSummaryUpdated }) => {
    const [items, setItems] = useState<RuntimeErrorLogItem[]>([]);
    const [summary, setSummary] = useState<RuntimeErrorSummary | null>(null);
    const [statusFilter, setStatusFilter] = useState<RuntimeErrorStatus | "ALL">("OPEN");
    const [sourceFilter, setSourceFilter] = useState<string>("ALL");
    const [query, setQuery] = useState("");
    const [appliedQuery, setAppliedQuery] = useState("");
    const [page, setPage] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [expandedId, setExpandedId] = useState<number | null>(null);
    const [mutatingId, setMutatingId] = useState<number | null>(null);
    const [resolvingAll, setResolvingAll] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const [pageRes, sumRes] = await Promise.all([
                adminService.listErrorLogs({
                    status: statusFilter,
                    source: sourceFilter === "ALL" ? undefined : sourceFilter,
                    q: appliedQuery || undefined,
                    page,
                    size: 12,
                }),
                adminService.getErrorLogSummary(),
            ]);
            setItems(Array.isArray(pageRes?.content) ? pageRes.content : []);
            setTotalPages(typeof pageRes?.totalPages === "number" ? pageRes.totalPages : 1);
            setSummary(sumRes);
            onSummaryUpdated?.(sumRes?.openCount ?? 0);
        } catch (err) {
            if (isUnauthorized(err)) {
                onUnauthorized();
                return;
            }
            setError(getAdminErrorMessage(err, "Không tải được danh sách cảnh báo lỗi."));
        } finally {
            setLoading(false);
        }
    }, [statusFilter, sourceFilter, appliedQuery, page, onUnauthorized, onSummaryUpdated]);

    useEffect(() => {
        void load();
    }, [load]);

    const handleUpdateStatus = async (id: number, nextStatus: RuntimeErrorStatus) => {
        setMutatingId(id);
        setError("");
        try {
            await adminService.updateErrorLogStatus(id, nextStatus);
            await load();
        } catch (err) {
            if (isUnauthorized(err)) {
                onUnauthorized();
                return;
            }
            setError(getAdminErrorMessage(err, "Không cập nhật được trạng thái lỗi."));
        } finally {
            setMutatingId(null);
        }
    };

    const handleResolveAll = async () => {
        setResolvingAll(true);
        setError("");
        try {
            await adminService.resolveAllErrorLogs("Đã đóng hàng loạt từ Admin");
            await load();
        } catch (err) {
            if (isUnauthorized(err)) {
                onUnauthorized();
                return;
            }
            setError(getAdminErrorMessage(err, "Không đóng được các lỗi đang mở."));
        } finally {
            setResolvingAll(false);
        }
    };

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        setPage(0);
        setAppliedQuery(query.trim());
    };

    return (
        <div className="kb-err-panel">
            <div className="kb-err-kpis">
                <div className="kb-err-kpi">
                    <span className="kb-err-kpi__label">Đang mở</span>
                    <strong className="kb-err-kpi__val kb-err-kpi__val--danger">{summary?.openCount ?? 0}</strong>
                </div>
                <div className="kb-err-kpi">
                    <span className="kb-err-kpi__label">Backend 500</span>
                    <strong className="kb-err-kpi__val">{summary?.openBackend500 ?? 0}</strong>
                </div>
                <div className="kb-err-kpi">
                    <span className="kb-err-kpi__label">Frontend JS / 5xx</span>
                    <strong className="kb-err-kpi__val">{summary?.openFrontend ?? 0}</strong>
                </div>
                <div className="kb-err-kpi">
                    <span className="kb-err-kpi__label">24h qua</span>
                    <strong className="kb-err-kpi__val">{summary?.last24hCount ?? 0}</strong>
                </div>
            </div>

            <div className="admin-section">
                <div className="kb-err-toolbar">
                    <div className="kb-err-filter-tabs" role="tablist" aria-label="Trạng thái lỗi">
                        {(["OPEN", "RESOLVED", "IGNORED", "ALL"] as const).map((st) => (
                            <button
                                key={st}
                                type="button"
                                role="tab"
                                aria-selected={statusFilter === st}
                                className={`pbtn pbtn--sm${statusFilter === st ? " pbtn--primary" : ""}`}
                                onClick={() => {
                                    setStatusFilter(st);
                                    setPage(0);
                                }}
                            >
                                {st === "ALL" ? "Tất cả" : STATUS_LABELS[st]}
                            </button>
                        ))}
                    </div>

                    <div className="kb-err-toolbar-right">
                        <select
                            aria-label="Lọc nguồn lỗi"
                            className="kb-err-select"
                            value={sourceFilter}
                            onChange={(e) => {
                                setSourceFilter(e.target.value);
                                setPage(0);
                            }}
                        >
                            <option value="ALL">Mọi nguồn</option>
                            <option value="BACKEND_500">Backend 500</option>
                            <option value="FRONTEND">Tất cả Frontend</option>
                            <option value="FRONTEND_JS">Frontend JS</option>
                            <option value="FRONTEND_BOUNDARY">Crash UI</option>
                            <option value="FRONTEND_API_5XX">API 5xx</option>
                        </select>

                        <form onSubmit={handleSearch} className="kb-err-search">
                            <input
                                type="text"
                                className="kb-err-input"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Tìm mã lỗi, đường dẫn..."
                            />
                            <button type="submit" className="pbtn pbtn--sm">Tìm</button>
                        </form>

                        <button type="button" className="pbtn pbtn--sm" onClick={() => void load()}>
                            <PixelIcon name="refresh" size={14} />
                            Làm mới
                        </button>

                        {(summary?.openCount ?? 0) > 0 && (
                            <button
                                type="button"
                                className="pbtn pbtn--sm pbtn--sage"
                                disabled={resolvingAll}
                                onClick={() => void handleResolveAll()}
                            >
                                <PixelIcon name="check" size={14} />
                                {resolvingAll ? "Đang đóng..." : "Đóng tất cả"}
                            </button>
                        )}
                    </div>
                </div>

                {error && <div className="admin-error">{error}</div>}

                {loading ? (
                    <div className="admin-note">Đang tải danh sách cảnh báo lỗi...</div>
                ) : items.length === 0 ? (
                    <div className="admin-note">
                        <PixelIcon name="check" size={14} />
                        Không có lỗi nào khớp bộ lọc.
                    </div>
                ) : (
                    <div className="kb-err-list">
                        {items.map((item) => {
                            const expanded = expandedId === item.id;
                            const busy = mutatingId === item.id;
                            return (
                                <article key={item.id} className="kb-err-item">
                                    <div className="kb-err-item__head">
                                        <div className="kb-err-item__meta">
                                            <span className={`p-chip ${item.source === "BACKEND_500" ? "p-chip--rose" : "p-chip--mustard"}`}>
                                                {SOURCE_LABELS[item.source] ?? item.source}
                                            </span>
                                            <span className="p-chip">×{item.occurrenceCount}</span>
                                            {item.errorId && <code className="kb-err-code">#{item.errorId}</code>}
                                            <strong className="kb-err-type">{item.errorType || "Error"}</strong>
                                        </div>
                                        <div className="kb-err-item__actions">
                                            <button
                                                type="button"
                                                className="pbtn pbtn--sm"
                                                onClick={() => setExpandedId(expanded ? null : item.id)}
                                            >
                                                {expanded ? "Ẩn chi tiết" : "Chi tiết"}
                                            </button>
                                            {item.status !== "RESOLVED" && (
                                                <button
                                                    type="button"
                                                    className="pbtn pbtn--sm pbtn--sage"
                                                    disabled={busy}
                                                    onClick={() => void handleUpdateStatus(item.id, "RESOLVED")}
                                                >
                                                    Đã sửa
                                                </button>
                                            )}
                                            {item.status === "OPEN" && (
                                                <button
                                                    type="button"
                                                    className="pbtn pbtn--sm"
                                                    disabled={busy}
                                                    onClick={() => void handleUpdateStatus(item.id, "IGNORED")}
                                                >
                                                    Bỏ qua
                                                </button>
                                            )}
                                            {item.status !== "OPEN" && (
                                                <button
                                                    type="button"
                                                    className="pbtn pbtn--sm"
                                                    disabled={busy}
                                                    onClick={() => void handleUpdateStatus(item.id, "OPEN")}
                                                >
                                                    Mở lại
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <p className="kb-err-item__msg">{item.message || "(Không có thông điệp)"}</p>
                                    <div className="kb-err-item__sub">
                                        <span>{item.httpMethod ? `${item.httpMethod} ` : ""}{item.path || "/"}</span>
                                        <span>Người chơi: {item.userLabel || "Khách"}</span>
                                        <span>Gần nhất: {new Date(item.lastSeenAt).toLocaleString("vi-VN")}</span>
                                    </div>

                                    {expanded && (
                                        <div className="kb-err-detail">
                                            <div><strong>Lần đầu:</strong> {new Date(item.firstSeenAt).toLocaleString("vi-VN")} · <strong>IP:</strong> {item.clientIp || "—"}</div>
                                            <div><strong>UA:</strong> {item.userAgent || "—"}</div>
                                            {item.stackTrace && <pre className="kb-err-stack">{item.stackTrace}</pre>}
                                        </div>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                )}

                {totalPages > 1 && (
                    <div className="kb-err-pager">
                        <button
                            type="button"
                            className="pbtn pbtn--sm"
                            disabled={page <= 0}
                            onClick={() => setPage((p) => Math.max(0, p - 1))}
                        >
                            Trước
                        </button>
                        <span>Trang {page + 1} / {totalPages}</span>
                        <button
                            type="button"
                            className="pbtn pbtn--sm"
                            disabled={page + 1 >= totalPages}
                            onClick={() => setPage((p) => p + 1)}
                        >
                            Sau
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AdminErrorLogPanel;
