package com.karaoke.backend.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

public final class GiftCatalog {

    public record GiftItemDto(
            String id,
            String name,
            String emoji,
            String category,   // FREE | VIP
            String tier,       // FREE | VIP | PREMIUM
            int coinPrice,
            String effect,     // petals | sparks | noodles | hearts | silver | fireworks | gold_crown | super_stage
            String description,
            boolean checkinReward) {
    }

    public record CheckinDayRewardDto(
            int day,
            String giftId,
            String giftName,
            String giftEmoji,
            int giftQuantity,
            int bonusCoins,
            boolean milestone) {
    }

    private static final List<GiftItemDto> ITEMS = List.of(
            new GiftItemDto(
                    "rose",
                    "Hoa Hồng",
                    "🌹",
                    "FREE",
                    "FREE",
                    5,
                    "petals",
                    "Mưa cánh hoa hồng nhẹ nhàng cổ vũ giọng ca",
                    true
            ),
            new GiftItemDto(
                    "clap",
                    "Pháo Tay Cổ Vũ",
                    "👏",
                    "FREE",
                    "FREE",
                    5,
                    "sparks",
                    "Tràng pháo tay rộn ràng tiếp lửa sân khấu",
                    true
            ),
            new GiftItemDto(
                    "noodle",
                    "Tô Mì Tôm Nóng",
                    "🍜",
                    "FREE",
                    "FREE",
                    10,
                    "noodles",
                    "Đặc sản Karaoke Battle — cứu đói ca sĩ siêu hài",
                    true
            ),
            new GiftItemDto(
                    "heart",
                    "Bão Trái Tim",
                    "💖",
                    "FREE",
                    "FREE",
                    15,
                    "hearts",
                    "Chùm trái tim hồng rực bung tỏa khắp phòng",
                    true
            ),
            new GiftItemDto(
                    "silver_mic",
                    "Mic Bạc Ánh Trăng",
                    "🎤",
                    "VIP",
                    "VIP",
                    30,
                    "silver",
                    "Vầng sáng bạch kim vinh danh giọng hát đỉnh cao",
                    true
            ),
            new GiftItemDto(
                    "fireworks",
                    "Pháo Hoa Rực Rỡ",
                    "🎆",
                    "VIP",
                    "VIP",
                    60,
                    "fireworks",
                    "Pháo hoa đa sắc bung nở toàn sân khấu karaoke",
                    true
            ),
            new GiftItemDto(
                    "golden_crown",
                    "Vương Miện Hoàng Kim",
                    "👑",
                    "VIP",
                    "PREMIUM",
                    150,
                    "gold_crown",
                    "Hào quang vàng hoàng gia & banner VIP cực sang",
                    false
            ),
            new GiftItemDto(
                    "super_stage",
                    "Siêu Sân Khấu PREMIUM",
                    "🚀",
                    "VIP",
                    "PREMIUM",
                    300,
                    "super_stage",
                    "Full-screen pháo hoa + sao băng + vinh danh toàn phòng!",
                    false
            )
    );

    private static final Map<String, GiftItemDto> BY_ID = buildIndex();

    private static final List<CheckinDayRewardDto> CHECKIN_SCHEDULE = List.of(
            new CheckinDayRewardDto(1, "rose", "Hoa Hồng", "🌹", 3, 10, false),
            new CheckinDayRewardDto(2, "clap", "Pháo Tay Cổ Vũ", "👏", 5, 15, false),
            new CheckinDayRewardDto(3, "noodle", "Tô Mì Tôm Nóng", "🍜", 2, 20, false),
            new CheckinDayRewardDto(4, "rose", "Hoa Hồng", "🌹", 5, 25, false),
            new CheckinDayRewardDto(5, "heart", "Bão Trái Tim", "💖", 2, 35, false),
            new CheckinDayRewardDto(6, "silver_mic", "Mic Bạc Ánh Trăng", "🎤", 1, 45, false),
            new CheckinDayRewardDto(7, "fireworks", "Pháo Hoa Rực Rỡ", "🎆", 1, 100, true)
    );

    private GiftCatalog() {
    }

    private static Map<String, GiftItemDto> buildIndex() {
        Map<String, GiftItemDto> map = new LinkedHashMap<>();
        for (GiftItemDto item : ITEMS) {
            map.put(item.id(), item);
        }
        return Map.copyOf(map);
    }

    public static List<GiftItemDto> items() {
        return ITEMS;
    }

    public static Optional<GiftItemDto> findById(String giftId) {
        if (giftId == null) return Optional.empty();
        return Optional.ofNullable(BY_ID.get(giftId.trim().toLowerCase()));
    }

    public static List<CheckinDayRewardDto> checkinSchedule() {
        return CHECKIN_SCHEDULE;
    }

    public static CheckinDayRewardDto rewardForDay(int day) {
        int safeIndex = Math.floorMod(Math.max(1, day) - 1, CHECKIN_SCHEDULE.size());
        return CHECKIN_SCHEDULE.get(safeIndex);
    }

    /**
     * Quy đổi số tiền donate sang Xu Tặng Quà (MicXu):
     * - Cơ bản: 1.000đ = 10 Xu
     * - Từ 20.000đ trở lên: tặng thêm +10% Xu bonus
     * - Từ 50.000đ trở lên (PREMIUM): tặng thêm +20% Xu bonus
     */
    public static int calculateDonateCoins(int amountVnd) {
        if (amountVnd <= 0) return 0;
        long baseCoins = ((long) amountVnd * 10L) / 1_000L;
        if (amountVnd >= 50_000) {
            return (int) Math.round(baseCoins * 1.20);
        }
        if (amountVnd >= 20_000) {
            return (int) Math.round(baseCoins * 1.10);
        }
        return (int) Math.max(1L, baseCoins);
    }
}
