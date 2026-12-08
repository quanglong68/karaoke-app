package com.karaoke.backend.controller;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.persistence.PlayerAccountEntity;
import com.karaoke.backend.service.ClientIpResolver;
import com.karaoke.backend.service.GiftWalletService;
import com.karaoke.backend.service.PlayerAuthService;
import com.karaoke.backend.service.RateLimitService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/gifts")
public class GiftWalletController {

    private static final int READ_LIMIT = 90;
    private static final int ACTION_LIMIT = 45;
    private static final int CHECKIN_LIMIT = 20;
    private static final long WINDOW_MILLIS = 60_000L;

    private final GiftWalletService giftWalletService;
    private final PlayerAuthService playerAuthService;
    private final RateLimitService rateLimitService;
    private final ClientIpResolver clientIpResolver;

    public GiftWalletController(
            GiftWalletService giftWalletService,
            RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver) {
        this(giftWalletService, null, rateLimitService, clientIpResolver);
    }

    @Autowired
    public GiftWalletController(
            GiftWalletService giftWalletService,
            PlayerAuthService playerAuthService,
            RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver) {
        this.giftWalletService = giftWalletService;
        this.playerAuthService = playerAuthService;
        this.rateLimitService = rateLimitService;
        this.clientIpResolver = clientIpResolver;
    }

    @GetMapping("/catalog")
    public GiftWalletService.CatalogResponseDto catalog(HttpServletRequest request) {
        enforceRateLimit(request, "gifts-catalog", READ_LIMIT);
        return giftWalletService.getCatalog();
    }

    @PostMapping("/wallet/init")
    public GiftWalletService.WalletStateDto initWallet(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) GiftWalletService.WalletInitRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "gifts-wallet-init", ACTION_LIMIT);
        PlayerAccountEntity player = requireAuthenticatedPlayer(authHeader);
        return giftWalletService.lookupWallet(player.getWalletCode());
    }

    @GetMapping("/wallet/{walletCode}")
    public GiftWalletService.WalletStateDto lookupWallet(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable String walletCode,
            HttpServletRequest request) {
        enforceRateLimit(request, "gifts-wallet-lookup", READ_LIMIT);
        PlayerAccountEntity player = requireAuthenticatedPlayer(authHeader);
        return giftWalletService.lookupWallet(player.getWalletCode());
    }

    @PostMapping("/checkin")
    public GiftWalletService.CheckinResponseDto checkin(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) GiftWalletService.CheckinRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "gifts-checkin", CHECKIN_LIMIT);
        PlayerAccountEntity player = requireAuthenticatedPlayer(authHeader);
        return giftWalletService.dailyCheckin(
                new GiftWalletService.CheckinRequest(player.getWalletCode(), player.getDisplayName()));
    }

    @PostMapping("/buy")
    public GiftWalletService.BuyGiftResponseDto buyGift(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) GiftWalletService.BuyGiftRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "gifts-buy", ACTION_LIMIT);
        PlayerAccountEntity player = requireAuthenticatedPlayer(authHeader);
        if (body == null) {
            throw AppException.badRequest("GIFT_NOT_FOUND");
        }
        return giftWalletService.buyGift(
                new GiftWalletService.BuyGiftRequest(player.getWalletCode(), body.giftId(), body.quantity()));
    }

    @PostMapping("/send")
    public GiftWalletService.SendGiftResponseDto sendGift(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) GiftWalletService.SendGiftRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "gifts-send", ACTION_LIMIT);
        PlayerAccountEntity player = requireAuthenticatedPlayer(authHeader);
        if (body == null) {
            throw AppException.badRequest("GIFT_NOT_FOUND");
        }
        return giftWalletService.sendGift(new GiftWalletService.SendGiftRequest(
                player.getWalletCode(),
                body.roomId(),
                body.senderUserId(),
                player.getDisplayName(),
                body.targetUserId(),
                body.targetName(),
                body.giftId(),
                body.quantity()
        ));
    }

    private PlayerAccountEntity requireAuthenticatedPlayer(String authHeader) {
        if (playerAuthService == null) {
            throw AppException.unauthorized("AUTH_REQUIRED");
        }
        return playerAuthService.requirePlayer(authHeader);
    }

    private void enforceRateLimit(HttpServletRequest request, String action, int limit) {
        String key = action + ":" + clientIpResolver.resolve(request);
        RateLimitService.Decision decision = rateLimitService.check(key, limit, WINDOW_MILLIS);
        if (!decision.allowed()) {
            throw AppException.tooManyRequests("RATE_LIMITED", decision.retryAfterSeconds());
        }
    }
}
