package com.karaoke.backend.controller;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.service.ClientIpResolver;
import com.karaoke.backend.service.GiftWalletService;
import com.karaoke.backend.service.RateLimitService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/gifts")
public class GiftWalletController {

    private static final int READ_LIMIT = 90;
    private static final int ACTION_LIMIT = 45;
    private static final int CHECKIN_LIMIT = 20;
    private static final long WINDOW_MILLIS = 60_000L;

    private final GiftWalletService giftWalletService;
    private final RateLimitService rateLimitService;
    private final ClientIpResolver clientIpResolver;

    public GiftWalletController(
            GiftWalletService giftWalletService,
            RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver) {
        this.giftWalletService = giftWalletService;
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
            @RequestBody(required = false) GiftWalletService.WalletInitRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "gifts-wallet-init", ACTION_LIMIT);
        return giftWalletService.initOrGetWallet(body);
    }

    @GetMapping("/wallet/{walletCode}")
    public GiftWalletService.WalletStateDto lookupWallet(
            @PathVariable String walletCode,
            HttpServletRequest request) {
        enforceRateLimit(request, "gifts-wallet-lookup", READ_LIMIT);
        return giftWalletService.lookupWallet(walletCode);
    }

    @PostMapping("/checkin")
    public GiftWalletService.CheckinResponseDto checkin(
            @RequestBody(required = false) GiftWalletService.CheckinRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "gifts-checkin", CHECKIN_LIMIT);
        return giftWalletService.dailyCheckin(body);
    }

    @PostMapping("/buy")
    public GiftWalletService.BuyGiftResponseDto buyGift(
            @RequestBody(required = false) GiftWalletService.BuyGiftRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "gifts-buy", ACTION_LIMIT);
        return giftWalletService.buyGift(body);
    }

    @PostMapping("/send")
    public GiftWalletService.SendGiftResponseDto sendGift(
            @RequestBody(required = false) GiftWalletService.SendGiftRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "gifts-send", ACTION_LIMIT);
        return giftWalletService.sendGift(body);
    }

    private void enforceRateLimit(HttpServletRequest request, String action, int limit) {
        String key = action + ":" + clientIpResolver.resolve(request);
        RateLimitService.Decision decision = rateLimitService.check(key, limit, WINDOW_MILLIS);
        if (!decision.allowed()) {
            throw AppException.tooManyRequests("RATE_LIMITED", decision.retryAfterSeconds());
        }
    }
}
