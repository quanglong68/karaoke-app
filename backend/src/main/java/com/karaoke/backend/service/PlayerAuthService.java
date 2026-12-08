package com.karaoke.backend.service;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.persistence.AdminRepository;
import com.karaoke.backend.persistence.PlayerAccountEntity;
import com.karaoke.backend.persistence.PlayerAccountRepository;
import com.karaoke.backend.persistence.PlayerSessionEntity;
import com.karaoke.backend.persistence.PlayerSessionRepository;
import com.karaoke.backend.persistence.UserWalletEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

@Service
public class PlayerAuthService {

    private static final Logger log = LoggerFactory.getLogger(PlayerAuthService.class);

    private static final Pattern USERNAME_PATTERN = Pattern.compile("^[a-z0-9_.]{3,24}$");
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}$");
    private static final Pattern TOKEN_PATTERN = Pattern.compile("^[A-Za-z0-9_-]{43}$");
    private static final int MIN_PASSWORD_LEN = 6;
    private static final int MAX_PASSWORD_UTF8_BYTES = 72;
    private static final int MAX_AVATAR_BYTES = 2 * 1024 * 1024;
    private static final int LOCKOUT_THRESHOLD = 6;
    private static final long LOCKOUT_WINDOW_MS = 15 * 60 * 1000L;
    private static final long LOCKOUT_DURATION_MS = 15 * 60 * 1000L;
    private static final long LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000L;
    private static final String TAG_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

    public record RegisterRequest(
            String username,
            String password,
            String displayName,
            String email) {
    }

    public record LoginRequest(
            String identifier,
            String password) {
    }

    public record GoogleLoginRequest(
            String idToken) {
    }

    public record UpdateProfileRequest(
            String displayName,
            String bio,
            String avatarPreset) {
    }

    public record ChangePasswordRequest(
            String currentPassword,
            String newPassword) {
    }

    public record BuyVipPassRequest(
            String packageId) {
    }

    public record PlayerProfileDto(
            String id,
            String username,
            String email,
            String displayName,
            String avatarUrl,
            String bio,
            String playerTag,
            String walletCode,
            int coinBalance,
            int totalCoinsEarned,
            int totalGiftsSent,
            int checkinStreak,
            boolean checkedInToday,
            int nextCheckinDay,
            Map<String, Integer> inventory,
            boolean hasPassword,
            boolean hasGoogle,
            boolean vipActive,
            OffsetDateTime vipExpiresAt,
            boolean isPremium,
            OffsetDateTime createdAt) {
    }

    public record AdminSummaryDto(
            String username,
            String role,
            OffsetDateTime expiresAt) {
    }

    public record AuthResponseDto(
            String token,
            PlayerProfileDto player,
            boolean isNewAccount,
            String role,
            AdminSummaryDto admin) {
        public AuthResponseDto(String token, PlayerProfileDto player, boolean isNewAccount) {
            this(token, player, isNewAccount, "PLAYER", null);
        }

        public static AuthResponseDto forAdmin(AdminSummaryDto admin) {
            return new AuthResponseDto(null, null, false, "ADMIN", admin);
        }
    }

    public record BuyVipPassResponseDto(
            String packageId,
            int coinsSpent,
            int grantedHours,
            OffsetDateTime vipExpiresAt,
            PlayerProfileDto player) {
    }

    public record ChangePasswordResponseDto(
            boolean ok,
            String token) {
    }

    private record FailureState(int count, long windowStart, long lockedUntil) {
    }

    private final PlayerAccountRepository accountRepository;
    private final PlayerSessionRepository sessionRepository;
    private final AdminRepository adminRepository;
    private final GiftWalletService giftWalletService;
    private final GoogleIdTokenVerifierService googleVerifier;
    private final CloudinaryMediaService cloudinaryMediaService;
    private final PasswordEncoder passwordEncoder;
    private final SecureRandom secureRandom = new SecureRandom();
    private final Map<String, FailureState> loginFailures = new ConcurrentHashMap<>();
    private final long sessionTtlSeconds;
    private final String dummyHash;

    public PlayerAuthService(
            PlayerAccountRepository accountRepository,
            PlayerSessionRepository sessionRepository,
            AdminRepository adminRepository,
            GiftWalletService giftWalletService,
            GoogleIdTokenVerifierService googleVerifier,
            CloudinaryMediaService cloudinaryMediaService,
            PasswordEncoder passwordEncoder,
            @Value("${app.player.session-days:30}") long sessionDays) {
        this.accountRepository = accountRepository;
        this.sessionRepository = sessionRepository;
        this.adminRepository = adminRepository;
        this.giftWalletService = giftWalletService;
        this.googleVerifier = googleVerifier;
        this.cloudinaryMediaService = cloudinaryMediaService;
        this.passwordEncoder = passwordEncoder;
        this.sessionTtlSeconds = Math.max(1, sessionDays) * 24 * 60 * 60;
        this.dummyHash = passwordEncoder.encode(UUID.randomUUID().toString());
    }

    @Transactional
    public AuthResponseDto register(RegisterRequest request, String ip, String userAgent) {
        if (request == null) {
            throw AppException.badRequest("INVALID_USERNAME");
        }
        String username = normalizeUsername(request.username());
        if (!USERNAME_PATTERN.matcher(username).matches()) {
            throw AppException.badRequest("INVALID_USERNAME");
        }
        String email = normalizeOptionalEmail(request.email());
        validatePassword(request.password());

        if (accountRepository.existsByUsernameIgnoreCase(username)
                || adminRepository.findByUsername(username).isPresent()) {
            throw AppException.conflict("USERNAME_TAKEN");
        }
        if (email != null && accountRepository.existsByEmailIgnoreCase(email)) {
            throw AppException.conflict("EMAIL_TAKEN");
        }

        String displayName = sanitizeDisplayName(request.displayName(), username);
        UserWalletEntity wallet = giftWalletService.createBoundWallet(displayName);

        OffsetDateTime now = OffsetDateTime.now();
        PlayerAccountEntity account = new PlayerAccountEntity();
        account.setId(UUID.randomUUID().toString());
        account.setUsername(username);
        account.setEmail(email);
        account.setPasswordHash(passwordEncoder.encode(request.password()));
        account.setDisplayName(displayName);
        account.setAvatarUrl(PlayerCatalog.DEFAULT_AVATAR_PRESET);
        account.setBio("");
        account.setPlayerTag(generateUniqueTag());
        account.setWalletCode(wallet.getWalletCode());
        account.setPremium(false);
        account.setCreatedAt(now);
        account.setUpdatedAt(now);
        accountRepository.save(account);

        String token = issueSession(account, ip, userAgent);
        log.info("Registered player account {} ({}) with wallet {}", account.getUsername(), account.getPlayerTag(), wallet.getWalletCode());
        return new AuthResponseDto(token, toProfileDto(account), true);
    }

    @Transactional
    public AuthResponseDto login(LoginRequest request, String ip, String userAgent) {
        if (request == null || request.identifier() == null || request.password() == null) {
            throw AppException.unauthorized("INVALID_CREDENTIALS");
        }
        String identifier = request.identifier().trim().toLowerCase(Locale.ROOT);
        String password = request.password();
        if (identifier.isEmpty() || identifier.length() > 160
                || password.isEmpty() || password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_UTF8_BYTES) {
            throw AppException.unauthorized("INVALID_CREDENTIALS");
        }

        String lockKey = identifier + "|" + (ip == null ? "" : ip);
        ensureNotLocked(lockKey);

        Optional<PlayerAccountEntity> found = identifier.contains("@")
                ? accountRepository.findByEmailIgnoreCase(identifier)
                : accountRepository.findByUsernameIgnoreCase(identifier);

        PlayerAccountEntity account = found.orElse(null);
        String storedHash = (account != null && account.getPasswordHash() != null)
                ? account.getPasswordHash()
                : dummyHash;
        boolean matches = passwordEncoder.matches(password, storedHash);
        if (account == null || account.getPasswordHash() == null || !matches) {
            registerFailure(lockKey);
            throw AppException.unauthorized("INVALID_CREDENTIALS");
        }

        loginFailures.remove(lockKey);
        String token = issueSession(account, ip, userAgent);
        return new AuthResponseDto(token, toProfileDto(account), false);
    }

    @Transactional
    public AuthResponseDto loginWithGoogle(GoogleLoginRequest request, String ip, String userAgent) {
        String idToken = request != null ? request.idToken() : null;
        GoogleIdTokenVerifierService.GoogleIdentity identity = googleVerifier.verify(idToken);

        Optional<PlayerAccountEntity> existing = accountRepository.findByGoogleSub(identity.sub());
        if (existing.isEmpty() && identity.email() != null) {
            existing = accountRepository.findByEmailIgnoreCase(identity.email());
        }

        OffsetDateTime now = OffsetDateTime.now();
        boolean isNew = false;
        PlayerAccountEntity account;
        if (existing.isPresent()) {
            account = existing.get();
            boolean changed = false;
            if (account.getGoogleSub() == null) {
                account.setGoogleSub(identity.sub());
                changed = true;
            }
            if (account.getEmail() == null && identity.email() != null
                    && !accountRepository.existsByEmailIgnoreCase(identity.email())) {
                account.setEmail(identity.email());
                changed = true;
            }
            if (PlayerCatalog.DEFAULT_AVATAR_PRESET.equals(account.getAvatarUrl())
                    && identity.picture() != null && identity.picture().startsWith("https://")) {
                account.setAvatarUrl(truncate(identity.picture(), 500));
                changed = true;
            }
            if (changed) {
                account.setUpdatedAt(now);
                accountRepository.save(account);
            }
        } else {
            isNew = true;
            String baseDisplay = sanitizeDisplayName(identity.name(), deriveBaseNameFromEmail(identity.email()));
            String username = generateUniqueUsername(identity.email(), baseDisplay);
            UserWalletEntity wallet = giftWalletService.createBoundWallet(baseDisplay);

            account = new PlayerAccountEntity();
            account.setId(UUID.randomUUID().toString());
            account.setUsername(username);
            account.setEmail(identity.email());
            account.setGoogleSub(identity.sub());
            account.setDisplayName(baseDisplay);
            account.setAvatarUrl(identity.picture() != null && identity.picture().startsWith("https://")
                    ? truncate(identity.picture(), 500)
                    : PlayerCatalog.DEFAULT_AVATAR_PRESET);
            account.setBio("");
            account.setPlayerTag(generateUniqueTag());
            account.setWalletCode(wallet.getWalletCode());
            account.setPremium(false);
            account.setCreatedAt(now);
            account.setUpdatedAt(now);
            accountRepository.save(account);
            log.info("Created Google player account {} ({}) with wallet {}", username, account.getPlayerTag(), wallet.getWalletCode());
        }

        String token = issueSession(account, ip, userAgent);
        return new AuthResponseDto(token, toProfileDto(account), isNew);
    }

    @Transactional
    public Optional<PlayerAccountEntity> authenticateHeader(String authorizationHeader) {
        String raw = extractBearerToken(authorizationHeader);
        return authenticateToken(raw);
    }

    @Transactional
    public Optional<PlayerAccountEntity> authenticateToken(String rawToken) {
        if (rawToken == null || !TOKEN_PATTERN.matcher(rawToken).matches()) {
            return Optional.empty();
        }
        String hash = sha256Hex(rawToken);
        Optional<PlayerSessionEntity> sessionOpt = sessionRepository.findById(hash);
        if (sessionOpt.isEmpty()) {
            return Optional.empty();
        }
        PlayerSessionEntity session = sessionOpt.get();
        OffsetDateTime now = OffsetDateTime.now();
        if (!session.getExpiresAt().isAfter(now)) {
            sessionRepository.delete(session);
            return Optional.empty();
        }
        if (session.getLastSeenAt() == null
                || session.getLastSeenAt().plusNanos(LAST_SEEN_THROTTLE_MS * 1_000_000L).isBefore(now)) {
            session.setLastSeenAt(now);
            sessionRepository.save(session);
        }
        return Optional.of(session.getPlayer());
    }

    @Transactional
    public PlayerAccountEntity requirePlayer(String authorizationHeader) {
        return authenticateHeader(authorizationHeader)
                .orElseThrow(() -> AppException.unauthorized("AUTH_REQUIRED"));
    }

    @Transactional
    public void logout(String authorizationHeader) {
        String raw = extractBearerToken(authorizationHeader);
        if (raw == null || !TOKEN_PATTERN.matcher(raw).matches()) {
            return;
        }
        sessionRepository.deleteById(sha256Hex(raw));
    }

    @Transactional(readOnly = true)
    public PlayerProfileDto getProfile(String playerId) {
        PlayerAccountEntity account = accountRepository.findById(playerId)
                .orElseThrow(() -> AppException.notFound("PLAYER_NOT_FOUND"));
        return toProfileDto(account);
    }

    @Transactional
    public PlayerProfileDto updateProfile(String playerId, UpdateProfileRequest request) {
        if (request == null) {
            throw AppException.badRequest("INVALID_PROFILE");
        }
        PlayerAccountEntity account = accountRepository.findByIdForUpdate(playerId)
                .orElseThrow(() -> AppException.notFound("PLAYER_NOT_FOUND"));

        if (request.displayName() != null) {
            String trimmed = stripControlChars(request.displayName()).trim();
            if (trimmed.isEmpty() || trimmed.length() > 32) {
                throw AppException.badRequest("INVALID_PROFILE");
            }
            account.setDisplayName(trimmed);
            giftWalletService.syncDisplayName(account.getWalletCode(), trimmed);
        }

        if (request.bio() != null) {
            String cleanedBio = stripControlChars(request.bio()).trim();
            if (cleanedBio.length() > 120) {
                throw AppException.badRequest("INVALID_PROFILE");
            }
            account.setBio(cleanedBio);
        }

        if (request.avatarPreset() != null && !request.avatarPreset().isBlank()) {
            if (!PlayerCatalog.isValidPresetId(request.avatarPreset().trim())) {
                throw AppException.badRequest("INVALID_AVATAR_PRESET");
            }
            String oldUrl = account.getAvatarUrl();
            account.setAvatarUrl(PlayerCatalog.normalizePresetUrl(request.avatarPreset().trim()));
            cleanupOldCloudinaryAvatar(oldUrl);
        }

        account.setUpdatedAt(OffsetDateTime.now());
        accountRepository.save(account);
        return toProfileDto(account);
    }

    @Transactional
    public PlayerProfileDto uploadAvatar(String playerId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw AppException.badRequest("INVALID_IMAGE");
        }
        if (file.getSize() > MAX_AVATAR_BYTES) {
            throw AppException.payloadTooLarge("FILE_TOO_LARGE");
        }
        if (!cloudinaryMediaService.isConfigured()) {
            throw AppException.unavailable("CLOUDINARY_NOT_CONFIGURED");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw AppException.badRequest("INVALID_IMAGE");
        }
        if (bytes.length == 0 || bytes.length > MAX_AVATAR_BYTES || !isValidImageMagicBytes(bytes)) {
            throw AppException.badRequest("INVALID_IMAGE");
        }

        PlayerAccountEntity account = accountRepository.findByIdForUpdate(playerId)
                .orElseThrow(() -> AppException.notFound("PLAYER_NOT_FOUND"));

        String newUrl;
        try {
            newUrl = cloudinaryMediaService.uploadAvatar(bytes, "player_" + account.getId().substring(0, 8));
        } catch (IllegalStateException e) {
            throw AppException.unavailable(e.getMessage());
        } catch (IOException e) {
            log.warn("Avatar upload failed for player {}: {}", playerId, e.getMessage());
            throw AppException.internal("UPLOAD_FAILED");
        }

        String oldUrl = account.getAvatarUrl();
        account.setAvatarUrl(newUrl);
        account.setUpdatedAt(OffsetDateTime.now());
        accountRepository.save(account);
        cleanupOldCloudinaryAvatar(oldUrl);

        return toProfileDto(account);
    }

    @Transactional
    public ChangePasswordResponseDto changePassword(String playerId, ChangePasswordRequest request, String ip, String userAgent) {
        if (request == null) {
            throw AppException.badRequest("WEAK_PASSWORD");
        }
        validatePassword(request.newPassword());

        PlayerAccountEntity account = accountRepository.findByIdForUpdate(playerId)
                .orElseThrow(() -> AppException.notFound("PLAYER_NOT_FOUND"));

        if (account.getPasswordHash() != null) {
            String current = request.currentPassword() == null ? "" : request.currentPassword();
            if (!passwordEncoder.matches(current, account.getPasswordHash())) {
                throw AppException.unauthorized("INVALID_CURRENT_PASSWORD");
            }
        }

        account.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        account.setUpdatedAt(OffsetDateTime.now());
        accountRepository.save(account);

        sessionRepository.deleteAllByPlayerId(account.getId());
        String newToken = issueSession(account, ip, userAgent);
        return new ChangePasswordResponseDto(true, newToken);
    }

    @Transactional
    public BuyVipPassResponseDto buyVipPassWithCoins(String playerId, BuyVipPassRequest request) {
        String pkgId = request != null ? request.packageId() : null;
        PlayerCatalog.VipPackageDto pkg = PlayerCatalog.findVipPackage(pkgId)
                .orElseThrow(() -> AppException.badRequest("INVALID_VIP_PACKAGE"));

        // Lock order: account -> wallet consistently across the application.
        PlayerAccountEntity account = accountRepository.findByIdForUpdate(playerId)
                .orElseThrow(() -> AppException.notFound("PLAYER_NOT_FOUND"));

        giftWalletService.deductCoins(account.getWalletCode(), pkg.coinPrice());

        OffsetDateTime now = OffsetDateTime.now();
        OffsetDateTime base = (account.getVipExpiresAt() != null && account.getVipExpiresAt().isAfter(now))
                ? account.getVipExpiresAt()
                : now;
        OffsetDateTime nextExpiry = base.plusHours(pkg.durationHours());

        account.setVipExpiresAt(nextExpiry);
        account.setUpdatedAt(now);
        accountRepository.save(account);

        log.info("Player {} bought VIP package {} ({} MicXu -> +{}h, expires {})",
                account.getUsername(), pkg.id(), pkg.coinPrice(), pkg.durationHours(), nextExpiry);
        return new BuyVipPassResponseDto(
                pkg.id(),
                pkg.coinPrice(),
                pkg.durationHours(),
                nextExpiry,
                toProfileDto(account)
        );
    }

    @Transactional
    public void markPremiumAndSyncFromDonation(String accountId, boolean isPremium) {
        if (accountId == null || accountId.isBlank() || !isPremium) {
            return;
        }
        accountRepository.findByIdForUpdate(accountId).ifPresent(acc -> {
            if (!acc.isPremium()) {
                acc.setPremium(true);
                acc.setUpdatedAt(OffsetDateTime.now());
                accountRepository.save(acc);
            }
        });
    }

    public static boolean isVipActive(PlayerAccountEntity account) {
        return account != null
                && account.getVipExpiresAt() != null
                && account.getVipExpiresAt().isAfter(OffsetDateTime.now());
    }

    public PlayerProfileDto toProfileDto(PlayerAccountEntity account) {
        GiftWalletService.WalletStateDto wallet = giftWalletService.lookupWallet(account.getWalletCode());
        boolean vipActive = isVipActive(account);
        return new PlayerProfileDto(
                account.getId(),
                account.getUsername(),
                account.getEmail(),
                account.getDisplayName(),
                account.getAvatarUrl(),
                account.getBio() == null ? "" : account.getBio(),
                account.getPlayerTag(),
                account.getWalletCode(),
                wallet.coinBalance(),
                wallet.totalCoinsEarned(),
                wallet.totalGiftsSent(),
                wallet.checkinStreak(),
                wallet.checkedInToday(),
                wallet.nextCheckinDay(),
                wallet.inventory(),
                account.getPasswordHash() != null,
                account.getGoogleSub() != null,
                vipActive,
                account.getVipExpiresAt(),
                account.isPremium(),
                account.getCreatedAt()
        );
    }

    @Scheduled(cron = "0 30 3 * * *")
    @Transactional
    public void purgeExpiredSessions() {
        int removed = sessionRepository.deleteExpired(OffsetDateTime.now());
        if (removed > 0) {
            log.info("Purged {} expired player sessions", removed);
        }
    }

    private String issueSession(PlayerAccountEntity account, String ip, String userAgent) {
        byte[] bytes = new byte[32];
        secureRandom.nextBytes(bytes);
        String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        OffsetDateTime now = OffsetDateTime.now();

        PlayerSessionEntity session = new PlayerSessionEntity();
        session.setTokenHash(sha256Hex(rawToken));
        session.setPlayer(account);
        session.setExpiresAt(now.plusSeconds(sessionTtlSeconds));
        session.setLastSeenAt(now);
        session.setIp(truncate(ip, 64));
        session.setUserAgent(truncate(userAgent, 256));
        sessionRepository.save(session);
        return rawToken;
    }

    private void cleanupOldCloudinaryAvatar(String oldUrl) {
        if (oldUrl != null && oldUrl.startsWith("https://res.cloudinary.com/")) {
            cloudinaryMediaService.deleteByUrl(oldUrl);
        }
    }

    private String generateUniqueTag() {
        for (int i = 0; i < 15; i++) {
            StringBuilder sb = new StringBuilder("KRK");
            for (int j = 0; j < 4; j++) {
                sb.append(TAG_ALPHABET.charAt(secureRandom.nextInt(TAG_ALPHABET.length())));
            }
            String candidate = sb.toString();
            if (!accountRepository.existsByPlayerTagIgnoreCase(candidate)) {
                return candidate;
            }
        }
        return "KRK" + UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase(Locale.ROOT);
    }

    private String generateUniqueUsername(String email, String displayName) {
        String raw = email != null && email.contains("@")
                ? email.substring(0, email.indexOf('@'))
                : displayName;
        String cleaned = raw.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_.]", "");
        if (cleaned.length() < 3) {
            cleaned = "singer" + cleaned;
        }
        if (cleaned.length() > 18) {
            cleaned = cleaned.substring(0, 18);
        }
        if (!accountRepository.existsByUsernameIgnoreCase(cleaned)) {
            return cleaned;
        }
        for (int i = 0; i < 20; i++) {
            String candidate = cleaned + (100 + secureRandom.nextInt(900));
            if (!accountRepository.existsByUsernameIgnoreCase(candidate)) {
                return candidate;
            }
        }
        return "u_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
    }

    private void ensureNotLocked(String key) {
        FailureState state = loginFailures.get(key);
        if (state == null) return;
        long now = System.currentTimeMillis();
        if (state.lockedUntil() > now) {
            long retrySec = Math.max(1L, (state.lockedUntil() - now + 999L) / 1000L);
            throw AppException.tooManyRequests("ACCOUNT_LOCKED", retrySec);
        }
    }

    private void registerFailure(String key) {
        long now = System.currentTimeMillis();
        FailureState next = loginFailures.compute(key, (k, prev) -> {
            if (prev == null || now - prev.windowStart() > LOCKOUT_WINDOW_MS) {
                return new FailureState(1, now, 0L);
            }
            int count = prev.count() + 1;
            long lockedUntil = count >= LOCKOUT_THRESHOLD ? now + LOCKOUT_DURATION_MS : 0L;
            return new FailureState(count, prev.windowStart(), lockedUntil);
        });
        if (next != null && next.lockedUntil() > now) {
            throw AppException.tooManyRequests("ACCOUNT_LOCKED", LOCKOUT_DURATION_MS / 1000L);
        }
    }

    private static void validatePassword(String password) {
        if (password == null || password.length() < MIN_PASSWORD_LEN
                || password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_UTF8_BYTES) {
            throw AppException.badRequest("WEAK_PASSWORD");
        }
    }

    private static String normalizeUsername(String raw) {
        return raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeOptionalEmail(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String clean = raw.trim().toLowerCase(Locale.ROOT);
        if (clean.length() > 160 || !EMAIL_PATTERN.matcher(clean).matches()) {
            throw AppException.badRequest("INVALID_EMAIL");
        }
        return clean;
    }

    private static String deriveBaseNameFromEmail(String email) {
        if (email != null && email.contains("@")) {
            return email.substring(0, email.indexOf('@'));
        }
        return "Ca sĩ mới";
    }

    private static String sanitizeDisplayName(String raw, String fallback) {
        String candidate = raw == null ? "" : stripControlChars(raw).trim();
        if (candidate.isEmpty()) {
            candidate = fallback == null ? "Ca sĩ mới" : fallback;
        }
        if (candidate.length() > 32) {
            candidate = candidate.substring(0, 32);
        }
        return candidate;
    }

    private static String stripControlChars(String raw) {
        StringBuilder sb = new StringBuilder(raw.length());
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (!Character.isISOControl(c)) sb.append(c);
        }
        return sb.toString();
    }

    public static String extractBearerToken(String authorizationHeader) {
        if (authorizationHeader == null) return null;
        String trimmed = authorizationHeader.trim();
        if (trimmed.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return trimmed.substring(7).trim();
        }
        return null;
    }

    static boolean isValidImageMagicBytes(byte[] bytes) {
        if (bytes.length < 12) return false;
        // JPEG: FF D8 FF
        if ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) {
            return true;
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if ((bytes[0] & 0xFF) == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
                && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) {
            return true;
        }
        // WebP: RIFF....WEBP
        return bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P';
    }

    private static String sha256Hex(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String truncate(String value, int maxLen) {
        if (value == null) return null;
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }
}
