package com.karaoke.backend.controller;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.persistence.PlayerAccountEntity;
import com.karaoke.backend.service.ClientIpResolver;
import com.karaoke.backend.service.PlayerAuthService;
import com.karaoke.backend.service.RateLimitService;
import com.karaoke.backend.service.SupportPaymentService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/support")
public class SupportPaymentController {

    private static final int READ_LIMIT = 60;
    private static final int CREATE_LIMIT = 15;
    private static final long WINDOW_MILLIS = 60_000L;

    private final SupportPaymentService supportPaymentService;
    private final PlayerAuthService playerAuthService;
    private final RateLimitService rateLimitService;
    private final ClientIpResolver clientIpResolver;

    public SupportPaymentController(
            SupportPaymentService supportPaymentService,
            RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver) {
        this(supportPaymentService, null, rateLimitService, clientIpResolver);
    }

    @Autowired
    public SupportPaymentController(
            SupportPaymentService supportPaymentService,
            PlayerAuthService playerAuthService,
            RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver) {
        this.supportPaymentService = supportPaymentService;
        this.playerAuthService = playerAuthService;
        this.rateLimitService = rateLimitService;
        this.clientIpResolver = clientIpResolver;
    }

    @GetMapping("/summary")
    public SupportPaymentService.SupportSummaryDto getSummary(HttpServletRequest request) {
        enforceRateLimit(request, "support-summary", READ_LIMIT);
        return supportPaymentService.getSummary();
    }

    @PostMapping("/orders")
    public SupportPaymentService.SupportOrderDto createOrder(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) SupportPaymentService.CreateSupportOrderRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "support-order", CREATE_LIMIT);
        PlayerAccountEntity account = playerAuthService == null
                ? null
                : playerAuthService.authenticateHeader(authHeader).orElse(null);
        return supportPaymentService.createOrder(body, account);
    }

    @GetMapping("/orders/{orderCode}")
    public SupportPaymentService.SupportOrderDto getOrderStatus(
            @PathVariable String orderCode,
            HttpServletRequest request) {
        enforceRateLimit(request, "support-status", READ_LIMIT);
        return supportPaymentService.getOrderStatus(orderCode);
    }

    @GetMapping("/passes/{passCode}")
    public SupportPaymentService.SupporterPassDto verifyPass(
            @PathVariable String passCode,
            HttpServletRequest request) {
        enforceRateLimit(request, "support-pass", READ_LIMIT);
        return supportPaymentService.verifyPass(passCode);
    }

    @PostMapping("/sepay-webhook")
    public Map<String, Object> sepayWebhook(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) SupportPaymentService.SepayWebhookPayload payload) {
        return supportPaymentService.processSepayWebhook(authHeader, payload);
    }

    private void enforceRateLimit(HttpServletRequest request, String action, int limit) {
        String key = action + ":" + clientIpResolver.resolve(request);
        RateLimitService.Decision decision = rateLimitService.check(key, limit, WINDOW_MILLIS);
        if (!decision.allowed()) {
            throw AppException.tooManyRequests("RATE_LIMITED", decision.retryAfterSeconds());
        }
    }
}
