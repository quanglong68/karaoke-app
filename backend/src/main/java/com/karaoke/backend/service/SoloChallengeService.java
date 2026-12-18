package com.karaoke.backend.service;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.GameSettings;
import com.karaoke.backend.persistence.SoloDailyScoreEntity;
import com.karaoke.backend.persistence.SoloDailyScoreRepository;
import com.karaoke.backend.persistence.SongEntity;
import com.karaoke.backend.persistence.SongRepository;
import com.karaoke.backend.persistence.SongStatus;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.*;

@Service
public class SoloChallengeService {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final int DAILY_SONG_COUNT = 3;
    private static final int MAX_LYRICS_LENGTH = 2_000;
    private static final int MAX_PITCH_SAMPLES = 2_000;
    private static final double MIN_VOICED_HZ = 50.0;
    private static final double MAX_INPUT_PITCH_HZ = 2_000.0;

    public record SoloSongDto(
            String id,
            String songName,
            String videoUrl,
            double listenDuration,
            String lyrics) {
    }

    public record SoloLeaderboardEntryDto(
            int rank,
            String playerName,
            String avatarSeed,
            double totalScore,
            int songsCompleted) {
    }

    public record SoloDailyChallengeDto(
            String challengeDate,
            List<SoloSongDto> songs,
            List<SoloSongDto> allSongs,
            int countdownSeconds,
            int performanceSeconds,
            int minPerformanceSeconds,
            int successThreshold,
            double lyricsWeight,
            List<SoloLeaderboardEntryDto> leaderboard) {
    }

    private static final String[] VIRTUAL_SINGER_POOL = {
            "Nguyễn Hà Dương", "Trần Minh Quang", "Lê Thu Hà", "Phạm Hoàng Nam",
            "Vũ Thùy Linh", "Đặng Mai Phương", "Bùi Thanh Tùng", "Ngô Gia Huy",
            "Trịnh Thảo My", "Huỳnh Tấn Đạt", "Phan Khánh Linh", "Dương Minh Triết",
            "Võ Ngọc Ánh", "Mai Đức Trọng", "Đinh Bảo Ngọc", "Lâm Thế Vinh",
            "thánh hát nối", "miu lệch tông", "hoàng tử phòng trà", "cú đêm ktx",
            "trùm bolero", "ngọc ánh acoustic", "chúa tể nốt cao", "ca sĩ phòng tắm",
            "chiến thần karaoke", "hát hay hơn ca sĩ", "bá chủ mic vàng", "nữ hoàng luyến láy",
            "tay vợt tone trầm", "giọng ca ktx khu B", "sơn tùng bản real", "mê hát bỏ cơm"
    };

    public record SoloEvaluateRequest(String userLyrics, List<Double> pitchContour) {
    }

    public record SoloEvaluateResponse(
            String songId,
            double toneScore,
            double lyricsScore,
            double finalScore,
            boolean passed,
            int successThreshold,
            String referenceLyrics,
            String proofToken,
            boolean lyricsUnavailable) {
    }

    public record SoloSongScoreItem(String songId, double score, String proofToken) {
    }

    public record SoloFinishRequest(String playerName, String avatarSeed, List<SoloSongScoreItem> songScores) {
    }

    public record SoloFinishResponse(
            int rank,
            long totalPlayersToday,
            double totalScore,
            int songsCompleted,
            List<SoloLeaderboardEntryDto> leaderboard) {
    }

    private final SongRepository songRepository;
    private final SongCatalog songCatalog;
    private final PerformanceScorer performanceScorer;
    private final GameConfigService gameConfigService;
    private final SoloDailyScoreRepository soloDailyScoreRepository;
    private final byte[] hmacKeyBytes;

    @Autowired
    public SoloChallengeService(
            SongRepository songRepository,
            SongCatalog songCatalog,
            PerformanceScorer performanceScorer,
            GameConfigService gameConfigService,
            SoloDailyScoreRepository soloDailyScoreRepository,
            @Value("${ai.crypto-key:karaoke-solo-hmac-default-secret}") String hmacSecret) {
        this.songRepository = songRepository;
        this.songCatalog = songCatalog;
        this.performanceScorer = performanceScorer;
        this.gameConfigService = gameConfigService;
        this.soloDailyScoreRepository = soloDailyScoreRepository;
        String effectiveSecret = (hmacSecret != null && !hmacSecret.isBlank())
                ? hmacSecret.trim()
                : "karaoke-solo-hmac-default-secret";
        this.hmacKeyBytes = effectiveSecret.getBytes(StandardCharsets.UTF_8);
    }

    @Transactional(readOnly = true)
    public SoloDailyChallengeDto getDailyChallenge() {
        LocalDate today = LocalDate.now(VN_ZONE);
        List<SongEntity> activeSongs = new ArrayList<>(songRepository.findByStatusOrderByCreatedAtAsc(SongStatus.ACTIVE));
        List<SongEntity> dailySongs = pickDailySongs(today, activeSongs);
        GameSettings settings = gameConfigService.current();

        List<SoloSongDto> songDtos = dailySongs.stream()
                .map(SoloChallengeService::toSongDto)
                .toList();
        List<SoloSongDto> allSongDtos = activeSongs.stream()
                .map(SoloChallengeService::toSongDto)
                .toList();

        return new SoloDailyChallengeDto(
                today.toString(),
                songDtos,
                allSongDtos,
                settings.countdownSeconds(),
                settings.performanceSeconds(),
                settings.minPerformanceSeconds(),
                settings.successScore(),
                settings.lyricsWeight(),
                loadTopLeaderboard(today)
        );
    }

    private static SoloSongDto toSongDto(SongEntity s) {
        return new SoloSongDto(
                s.getId(),
                s.getSongName(),
                s.getVideoUrl(),
                s.getListenDuration(),
                s.getLyrics() != null ? s.getLyrics() : ""
        );
    }

    public SoloEvaluateResponse evaluateSong(String songId, SoloEvaluateRequest request) {
        SongEntity song = songRepository.findById(songId)
                .filter(s -> s.getStatus() == SongStatus.ACTIVE)
                .orElseThrow(() -> AppException.notFound("SONG_NOT_FOUND"));

        String rawUserLyrics = (request != null && request.userLyrics() != null) ? request.userLyrics() : "";
        String cleanUserLyrics = rawUserLyrics.length() > MAX_LYRICS_LENGTH
                ? rawUserLyrics.substring(0, MAX_LYRICS_LENGTH)
                : rawUserLyrics;
        List<Double> cleanPitch = sanitizePitchContour(request != null ? request.pitchContour() : null);

        List<Double> refPitch = songCatalog.pitchContour(song.getId());
        String refLyrics = song.getLyrics() != null ? song.getLyrics() : "";

        double lyricsScore = performanceScorer.calculateLyricsScore(cleanUserLyrics, refLyrics);
        double toneScore = performanceScorer.calculateToneScore(cleanPitch, refPitch);
        boolean lyricsUnavailable = performanceScorer.lyricsUnavailable(cleanUserLyrics, refLyrics);

        GameSettings settings = gameConfigService.current();
        double lyricsWeight = settings.lyricsWeight();
        double finalScore = lyricsUnavailable
                ? toneScore
                : (lyricsScore * lyricsWeight) + (toneScore * (1.0 - lyricsWeight));
        boolean passed = finalScore >= settings.successScore();

        double roundedFinal = round1(finalScore);
        String proofToken = signScoreProof(LocalDate.now(VN_ZONE), song.getId(), roundedFinal);

        return new SoloEvaluateResponse(
                song.getId(),
                round1(toneScore),
                round1(lyricsScore),
                roundedFinal,
                passed,
                settings.successScore(),
                refLyrics,
                proofToken,
                lyricsUnavailable
        );
    }

    @Transactional
    public SoloFinishResponse finishChallenge(SoloFinishRequest request) {
        if (request == null || request.playerName() == null || request.playerName().trim().isEmpty()) {
            throw AppException.badRequest("USER_NAME_INVALID");
        }
        String cleanName = sanitizeText(request.playerName(), 32, "USER_NAME_INVALID");
        String cleanSeed = (request.avatarSeed() != null && !request.avatarSeed().isBlank())
                ? sanitizeText(request.avatarSeed(), 36, "USER_NAME_INVALID")
                : cleanName;

        LocalDate today = LocalDate.now(VN_ZONE);
        List<SongEntity> activeSongs = songRepository.findByStatusOrderByCreatedAtAsc(SongStatus.ACTIVE);
        if (activeSongs.isEmpty()) {
            throw AppException.badRequest("NO_SONGS_AVAILABLE");
        }
        Set<String> allowedIds = new HashSet<>();
        for (SongEntity s : activeSongs) {
            allowedIds.add(s.getId());
        }

        List<SoloSongScoreItem> items = request.songScores() == null ? List.of() : request.songScores();
        if (items.isEmpty() || items.size() > DAILY_SONG_COUNT) {
            throw AppException.badRequest("INVALID_SOLO_SCORES");
        }

        Set<String> seenSongs = new HashSet<>();
        double totalScore = 0.0;
        for (SoloSongScoreItem item : items) {
            if (item == null || item.songId() == null || !allowedIds.contains(item.songId())) {
                throw AppException.badRequest("INVALID_SOLO_SONG");
            }
            if (!seenSongs.add(item.songId())) {
                throw AppException.badRequest("DUPLICATE_SOLO_SONG");
            }
            double clamped = Double.isFinite(item.score()) ? Math.max(0.0, Math.min(100.0, item.score())) : 0.0;
            double rounded = round1(clamped);
            if (!verifyScoreProof(today, item.songId(), rounded, item.proofToken())) {
                throw AppException.badRequest("INVALID_SOLO_SCORE_PROOF");
            }
            totalScore += rounded;
        }
        totalScore = round1(totalScore);

        SoloDailyScoreEntity entity = new SoloDailyScoreEntity();
        entity.setChallengeDate(today);
        entity.setPlayerName(cleanName);
        entity.setAvatarSeed(cleanSeed);
        entity.setTotalScore(totalScore);
        entity.setSongsCompleted(seenSongs.size());
        entity.setCreatedAt(OffsetDateTime.now());
        soloDailyScoreRepository.save(entity);

        long betterReal = soloDailyScoreRepository.countByChallengeDateAndTotalScoreGreaterThan(today, totalScore);
        long realPlayers = soloDailyScoreRepository.countByChallengeDate(today);
        List<VirtualSinger> virtualSingers = buildVirtualSingers(today);
        final double playerTotalScore = totalScore;
        long betterVirtual = virtualSingers.stream().filter(v -> v.totalScore() > playerTotalScore).count();
        int rank = (int) (betterReal + betterVirtual + 1L);
        long totalPlayers = realPlayers + virtualSingers.size();

        return new SoloFinishResponse(
                rank,
                totalPlayers,
                totalScore,
                seenSongs.size(),
                loadTopLeaderboard(today)
        );
    }

    private record VirtualSinger(String playerName, String avatarSeed, double totalScore, int songsCompleted, boolean isReal) {
    }

    private List<SongEntity> pickDailySongs(LocalDate date, List<SongEntity> activeSource) {
        if (activeSource.isEmpty()) {
            return List.of();
        }
        List<SongEntity> shuffled = new ArrayList<>(activeSource);
        Collections.shuffle(shuffled, new Random(date.toEpochDay() * 31_337L + 7L));
        int count = Math.min(DAILY_SONG_COUNT, shuffled.size());
        List<SongEntity> picked = new ArrayList<>(count);
        Set<String> usedBaseTitles = new HashSet<>();
        for (SongEntity song : shuffled) {
            if (picked.size() >= count) {
                break;
            }
            String baseTitle = canonicalSongBaseTitle(song.getSongName());
            if (baseTitle.isEmpty() || usedBaseTitles.add(baseTitle)) {
                picked.add(song);
            }
        }
        for (SongEntity song : shuffled) {
            if (picked.size() >= count) {
                break;
            }
            if (!picked.contains(song)) {
                picked.add(song);
            }
        }
        return picked;
    }

    static String canonicalSongBaseTitle(String rawTitle) {
        if (rawTitle == null) {
            return "";
        }
        String cleaned = rawTitle.trim().toLowerCase(Locale.ROOT)
                .replaceAll("\\s*\\((?:đoạn|part)\\s*\\d+\\)\\s*$", "")
                .replaceAll("\\s+\\d+$", "")
                .replaceAll("\\s+", " ")
                .trim();
        return cleaned;
    }

    private List<VirtualSinger> buildVirtualSingers(LocalDate date) {
        Random rng = new Random(date.toEpochDay() * 31_337L + 101L);
        List<String> pool = new ArrayList<>(Arrays.asList(VIRTUAL_SINGER_POOL));
        Collections.shuffle(pool, rng);

        List<VirtualSinger> bots = new ArrayList<>(10);
        double currentScore = 248.0 + rng.nextInt(180) / 10.0; // Top 1 dao động 248.0 - 265.9đ
        for (int i = 0; i < 10; i++) {
            String name = pool.get(i % pool.size());
            bots.add(new VirtualSinger(
                    name,
                    "solo-bot-" + date + "-" + i,
                    round1(Math.max(120.0, currentScore)),
                    DAILY_SONG_COUNT,
                    false
            ));
            currentScore -= (8.5 + rng.nextInt(85) / 10.0);
        }
        return bots;
    }

    private List<SoloLeaderboardEntryDto> loadTopLeaderboard(LocalDate date) {
        List<SoloDailyScoreEntity> rows = soloDailyScoreRepository
                .findByChallengeDateOrderByTotalScoreDescCreatedAtAsc(date, PageRequest.of(0, 50));

        List<VirtualSinger> combined = new ArrayList<>(rows.size() + 10);
        for (SoloDailyScoreEntity row : rows) {
            combined.add(new VirtualSinger(
                    row.getPlayerName(),
                    row.getAvatarSeed(),
                    round1(row.getTotalScore()),
                    row.getSongsCompleted(),
                    true
            ));
        }
        combined.addAll(buildVirtualSingers(date));

        combined.sort((a, b) -> {
            int scoreCmp = Double.compare(b.totalScore(), a.totalScore());
            if (scoreCmp != 0) return scoreCmp;
            return Boolean.compare(b.isReal(), a.isReal());
        });

        int limit = Math.min(10, combined.size());
        List<SoloLeaderboardEntryDto> list = new ArrayList<>(limit);
        for (int i = 0; i < limit; i++) {
            VirtualSinger entry = combined.get(i);
            list.add(new SoloLeaderboardEntryDto(
                    i + 1,
                    entry.playerName(),
                    entry.avatarSeed(),
                    entry.totalScore(),
                    entry.songsCompleted()
            ));
        }
        return list;
    }

    private static List<Double> sanitizePitchContour(List<Double> rawPitch) {
        if (rawPitch == null || rawPitch.isEmpty()) {
            return List.of();
        }
        List<Double> sanitized = new ArrayList<>(Math.min(rawPitch.size(), MAX_PITCH_SAMPLES));
        for (Double sample : rawPitch) {
            if (sanitized.size() >= MAX_PITCH_SAMPLES) break;
            if (sample == null || !Double.isFinite(sample) || sample < MIN_VOICED_HZ || sample > MAX_INPUT_PITCH_HZ) {
                sanitized.add(0.0);
            } else {
                sanitized.add(sample);
            }
        }
        return sanitized;
    }

    private static String sanitizeText(String raw, int maxLen, String errorCode) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > maxLen) {
            throw AppException.badRequest(errorCode);
        }
        for (int i = 0; i < trimmed.length(); i++) {
            if (Character.isISOControl(trimmed.charAt(i))) {
                throw AppException.badRequest(errorCode);
            }
        }
        return trimmed;
    }

    private static double round1(double value) {
        return Math.round(value * 10.0) / 10.0;
    }

    private String signScoreProof(LocalDate date, String songId, double score) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(hmacKeyBytes, "HmacSHA256"));
            String payload = date + "|" + songId + "|" + String.format(Locale.ROOT, "%.1f", score);
            byte[] sig = mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(sig);
        } catch (Exception e) {
            throw new IllegalStateException("Cannot sign solo score proof", e);
        }
    }

    private boolean verifyScoreProof(LocalDate today, String songId, double score, String providedToken) {
        if (providedToken == null || providedToken.isBlank()) {
            return false;
        }
        byte[] provided = providedToken.trim().getBytes(StandardCharsets.UTF_8);
        byte[] expectedToday = signScoreProof(today, songId, score).getBytes(StandardCharsets.UTF_8);
        if (MessageDigest.isEqual(expectedToday, provided)) {
            return true;
        }
        byte[] expectedYesterday = signScoreProof(today.minusDays(1), songId, score).getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(expectedYesterday, provided);
    }
}
