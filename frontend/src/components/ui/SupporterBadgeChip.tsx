import PixelIcon from "./PixelIcon";

interface SupporterBadgeChipProps {
    badge?: string | null;
}

export default function SupporterBadgeChip({ badge }: SupporterBadgeChipProps) {
    if (!badge || badge === "NONE") {
        return null;
    }

    if (badge === "VIP_HOST") {
        return (
            <span
                className="kb-badge-chip kb-badge-chip--vip"
                title="Chủ phòng Đại Tiệc VIP (Phòng 12 người)"
            >
                <PixelIcon name="crown" size={11} />
                VIP
            </span>
        );
    }

    return (
        <span
            className="kb-badge-chip kb-badge-chip--supporter"
            title="Nhà tài trợ Mì Tôm cứu đói chủ server"
        >
            <PixelIcon name="crown" size={11} />
            Mì Tôm
        </span>
    );
}
