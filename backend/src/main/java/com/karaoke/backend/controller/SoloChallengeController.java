package com.karaoke.backend.controller;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.service.ClientIpResolver;
import com.karaoke.backend.service.RateLimitService;
import com.karaoke.backend.service.SoloChallengeService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/solo")
public class SoloChallengeController {

    private static final int DAILY_LIMIT = 60;
    private static final int EVALUATE_LIMIT = 30;
    private static final int FINISH_LIMIT = 20;
    private static final long WINDOW_MILLIS = 60_000L;

    private final SoloChallengeService soloChallengeService;
    private final RateLimitService rateLimitService;
    private final ClientIpResolver clientIpResolver;

    public SoloChallengeController(
            SoloChallengeService soloChallengeService,
            RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver) {
        this.soloChallengeService = soloChallengeService;
        this.rateLimitService = rateLimitService;
        this.clientIpResolver = clientIpResolver;
    }

    @GetMapping("/daily")
    public SoloChallengeService.SoloDailyChallengeDto getDailyChallenge(HttpServletRequest request) {
        enforceRateLimit(request, "solo-daily", DAILY_LIMIT);
        return soloChallengeService.getDailyChallenge();
    }

    @PostMapping("/evaluate/{songId}")
    public SoloChallengeService.SoloEvaluateResponse evaluateSong(
            @PathVariable String songId,
            @RequestBody(required = false) SoloChallengeService.SoloEvaluateRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "solo-evaluate", EVALUATE_LIMIT);
        return soloChallengeService.evaluateSong(songId, body);
    }

    @PostMapping("/finish")
    public SoloChallengeService.SoloFinishResponse finishChallenge(
            @RequestBody(required = false) SoloChallengeService.SoloFinishRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "solo-finish", FINISH_LIMIT);
        return soloChallengeService.finishChallenge(body);
    }

    private void enforceRateLimit(HttpServletRequest request, String action, int limit) {
        String key = action + ":" + clientIpResolver.resolve(request);
        RateLimitService.Decision decision = rateLimitService.check(key, limit, WINDOW_MILLIS);
        if (!decision.allowed()) {
            throw AppException.tooManyRequests("RATE_LIMITED", decision.retryAfterSeconds());
        }
    }
}
