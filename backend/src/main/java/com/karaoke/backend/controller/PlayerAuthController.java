package com.karaoke.backend.controller;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.persistence.PlayerAccountEntity;
import com.karaoke.backend.service.AdminAuthService;
import com.karaoke.backend.service.ClientIpResolver;
import com.karaoke.backend.service.GoogleIdTokenVerifierService;
import com.karaoke.backend.service.PlayerAuthService;
import com.karaoke.backend.service.PlayerCatalog;
import com.karaoke.backend.service.RateLimitService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.Duration;
import java.util.List;
import java.util.Map;

@RestController
public class PlayerAuthController {

    private static final int AUTH_LIMIT = 20;
    private static final int ADMIN_LOGIN_LIMIT = 10;
    private static final long ADMIN_LOGIN_WINDOW_MILLIS = 10 * 60 * 1000L;
    private static final int READ_LIMIT = 90;
    private static final int MUTATE_LIMIT = 30;
    private static final int AVATAR_LIMIT = 10;
    private static final long WINDOW_MILLIS = 60_000L;

    public record PlayerPublicConfigDto(
            String googleClientId,
            List<PlayerCatalog.AvatarPresetDto> avatarPresets,
            List<PlayerCatalog.VipPackageDto> vipPackages) {
    }

    private final PlayerAuthService playerAuthService;
    private final AdminAuthService adminAuthService;
    private final GoogleIdTokenVerifierService googleVerifier;
    private final RateLimitService rateLimitService;
    private final ClientIpResolver clientIpResolver;
    private final boolean adminCookieSecure;

    public PlayerAuthController(
            PlayerAuthService playerAuthService,
            AdminAuthService adminAuthService,
            GoogleIdTokenVerifierService googleVerifier,
            RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver,
            @Value("${app.admin.cookie-secure:true}") boolean adminCookieSecure) {
        this.playerAuthService = playerAuthService;
        this.adminAuthService = adminAuthService;
        this.googleVerifier = googleVerifier;
        this.rateLimitService = rateLimitService;
        this.clientIpResolver = clientIpResolver;
        this.adminCookieSecure = adminCookieSecure;
    }

    @GetMapping("/api/players/config")
    public PlayerPublicConfigDto getConfig(HttpServletRequest request) {
        enforceRateLimit(request, "player-config", READ_LIMIT);
        return new PlayerPublicConfigDto(
                googleVerifier.getGoogleClientId(),
                PlayerCatalog.avatarPresets(),
                PlayerCatalog.vipPackages()
        );
    }

    @PostMapping("/api/auth/register")
    public PlayerAuthService.AuthResponseDto register(
            @RequestBody(required = false) PlayerAuthService.RegisterRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "player-register", AUTH_LIMIT);
        return playerAuthService.register(body, clientIpResolver.resolve(request), request.getHeader("User-Agent"));
    }

    @PostMapping("/api/auth/login")
    public ResponseEntity<PlayerAuthService.AuthResponseDto> login(
            @RequestBody(required = false) PlayerAuthService.LoginRequest body,
            HttpServletRequest request) {
        String clientIp = clientIpResolver.resolve(request);
        enforceRateLimit(request, "player-login", AUTH_LIMIT);

        if (body != null && adminAuthService.isAdminUsername(body.identifier())) {
            RateLimitService.Decision adminDecision = rateLimitService.check(
                    "admin-login:" + clientIp, ADMIN_LOGIN_LIMIT, ADMIN_LOGIN_WINDOW_MILLIS);
            if (!adminDecision.allowed()) {
                throw AppException.tooManyRequests("RATE_LIMITED", adminDecision.retryAfterSeconds());
            }
            AdminAuthService.LoginResult adminResult = adminAuthService.login(
                    body.identifier(), body.password(), clientIp, request.getHeader("User-Agent"));
            AdminAuthService.AdminSession session = adminResult.session();
            ResponseCookie cookie = ResponseCookie.from(AdminAuthService.COOKIE_NAME, adminResult.token())
                    .httpOnly(true)
                    .secure(adminCookieSecure)
                    .sameSite("Strict")
                    .path("/api/admin")
                    .maxAge(Duration.ofSeconds(adminAuthService.sessionTtlSeconds()))
                    .build();
            PlayerAuthService.AdminSummaryDto summary = new PlayerAuthService.AdminSummaryDto(
                    session.username(), session.role().name(), session.expiresAt());
            return ResponseEntity.ok()
                    .header(HttpHeaders.SET_COOKIE, cookie.toString())
                    .body(PlayerAuthService.AuthResponseDto.forAdmin(summary));
        }

        return ResponseEntity.ok(
                playerAuthService.login(body, clientIp, request.getHeader("User-Agent")));
    }

    @PostMapping("/api/auth/google")
    public PlayerAuthService.AuthResponseDto loginWithGoogle(
            @RequestBody(required = false) PlayerAuthService.GoogleLoginRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "player-google", AUTH_LIMIT);
        return playerAuthService.loginWithGoogle(body, clientIpResolver.resolve(request), request.getHeader("User-Agent"));
    }

    @GetMapping("/api/auth/me")
    public PlayerAuthService.PlayerProfileDto me(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            HttpServletRequest request) {
        enforceRateLimit(request, "player-me", READ_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        return playerAuthService.getProfile(player.getId());
    }

    @PostMapping("/api/auth/logout")
    public Map<String, Boolean> logout(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            HttpServletRequest request) {
        enforceRateLimit(request, "player-logout", MUTATE_LIMIT);
        playerAuthService.logout(authHeader);
        return Map.of("ok", true);
    }

    @PutMapping("/api/auth/profile")
    public PlayerAuthService.PlayerProfileDto updateProfile(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) PlayerAuthService.UpdateProfileRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "player-profile", MUTATE_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        return playerAuthService.updateProfile(player.getId(), body);
    }

    @PostMapping("/api/auth/avatar")
    public PlayerAuthService.PlayerProfileDto uploadAvatar(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestParam("file") MultipartFile file,
            HttpServletRequest request) {
        enforceRateLimit(request, "player-avatar", AVATAR_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        return playerAuthService.uploadAvatar(player.getId(), file);
    }

    @PutMapping("/api/auth/password")
    public PlayerAuthService.ChangePasswordResponseDto changePassword(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) PlayerAuthService.ChangePasswordRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "player-password", AUTH_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        return playerAuthService.changePassword(
                player.getId(), body, clientIpResolver.resolve(request), request.getHeader("User-Agent"));
    }

    @PostMapping("/api/auth/vip-pass/buy")
    public PlayerAuthService.BuyVipPassResponseDto buyVipPass(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) PlayerAuthService.BuyVipPassRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "player-vip-buy", MUTATE_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        return playerAuthService.buyVipPassWithCoins(player.getId(), body);
    }

    private void enforceRateLimit(HttpServletRequest request, String action, int limit) {
        String key = action + ":" + clientIpResolver.resolve(request);
        RateLimitService.Decision decision = rateLimitService.check(key, limit, WINDOW_MILLIS);
        if (!decision.allowed()) {
            throw AppException.tooManyRequests("RATE_LIMITED", decision.retryAfterSeconds());
        }
    }
}
