package com.karaoke.backend.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

public final class PlayerCatalog {

    public record AvatarPresetDto(
            String id,
            String label,
            String emoji,
            String bgFrom,
            String bgTo,
            String accent) {
    }

    public record VipPackageDto(
            String id,
            String name,
            String subtitle,
            int coinPrice,
            int durationHours,
            int displayDays,
            String badgeTag) {
    }

    public static final String DEFAULT_AVATAR_PRESET = "preset:mic-star";

    private static final List<AvatarPresetDto> AVATAR_PRESETS = List.of(
            new AvatarPresetDto("mic-star", "Sao Mic Vàng", "🎤", "#FF9A8B", "#FF6A88", "#FFF3D1"),
            new AvatarPresetDto("neon-cat", "Mèo Lo-fi", "🐱", "#A18CD1", "#FBC2EB", "#2D1B4E"),
            new AvatarPresetDto("vinyl-fox", "Cáo Đĩa Than", "🦊", "#F6D365", "#FDA085", "#4A2311"),
            new AvatarPresetDto("disco-bear", "Gấu Disco", "🐻", "#84FAB0", "#8FD3F4", "#153E46"),
            new AvatarPresetDto("synth-bunny", "Thỏ Synthwave", "🐰", "#FF9A9E", "#FECFEF", "#5E1E39"),
            new AvatarPresetDto("crown-shiba", "Shiba Hoàng Gia", "🐶", "#FBD786", "#F7797D", "#4F1B1D"),
            new AvatarPresetDto("lofi-panda", "Gấu Trúc Chill", "🐼", "#CFD9DF", "#E2EBF0", "#222E3A"),
            new AvatarPresetDto("rock-duck", "Vịt Rock Star", "🦆", "#43E97B", "#38F9D7", "#0F3D2E"),
            new AvatarPresetDto("melody-owl", "Cú Đêm Giai Điệu", "🦉", "#667EEA", "#764BA2", "#F5F3FF"),
            new AvatarPresetDto("astro-frog", "Ếch Phi Hành Gia", "🐸", "#30CFD0", "#330867", "#E6FFFA"),
            new AvatarPresetDto("cherry-dj", "DJ Cherry", "🍒", "#F093FB", "#F5576C", "#FFF0F6"),
            new AvatarPresetDto("golden-dragon", "Rồng Sân Khấu", "🐉", "#F7971E", "#FFD200", "#4A2500")
    );

    private static final Map<String, AvatarPresetDto> PRESETS_BY_ID;

    private static final List<VipPackageDto> VIP_PACKAGES = List.of(
            new VipPackageDto("DAY_1", "Vé Phòng 1 Ngày", "1 ngày + 8h bù giờ nghỉ server · Mở phòng 8 người", 30, 32, 1, "Tiết kiệm"),
            new VipPackageDto("WEEK_1", "Vé Phòng 7 Ngày", "Tạo phòng VIP thả ga cả tuần (tiết kiệm 14%)", 180, 168, 7, "Phổ biến"),
            new VipPackageDto("MONTH_1", "Vé Phòng 30 Ngày", "Chủ phòng VIP trọn tháng (tiết kiệm 44%)", 500, 720, 30, "Siêu hời")
    );

    private static final Map<String, VipPackageDto> VIP_BY_ID;

    static {
        Map<String, AvatarPresetDto> presets = new LinkedHashMap<>();
        for (AvatarPresetDto p : AVATAR_PRESETS) {
            presets.put(p.id(), p);
        }
        PRESETS_BY_ID = Map.copyOf(presets);

        Map<String, VipPackageDto> vips = new LinkedHashMap<>();
        for (VipPackageDto v : VIP_PACKAGES) {
            vips.put(v.id(), v);
        }
        VIP_BY_ID = Map.copyOf(vips);
    }

    private PlayerCatalog() {
    }

    public static List<AvatarPresetDto> avatarPresets() {
        return AVATAR_PRESETS;
    }

    public static boolean isValidPresetId(String presetId) {
        if (presetId == null) return false;
        String clean = presetId.startsWith("preset:") ? presetId.substring("preset:".length()) : presetId;
        return PRESETS_BY_ID.containsKey(clean);
    }

    public static String normalizePresetUrl(String presetId) {
        String clean = presetId.startsWith("preset:") ? presetId.substring("preset:".length()) : presetId;
        return "preset:" + clean;
    }

    public static List<VipPackageDto> vipPackages() {
        return VIP_PACKAGES;
    }

    public static Optional<VipPackageDto> findVipPackage(String packageId) {
        if (packageId == null) return Optional.empty();
        return Optional.ofNullable(VIP_BY_ID.get(packageId.trim().toUpperCase()));
    }
}
