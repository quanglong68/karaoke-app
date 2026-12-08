package com.karaoke.backend.controller;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.persistence.PlayerAccountEntity;
import com.karaoke.backend.service.ClientIpResolver;
import com.karaoke.backend.service.FriendshipService;
import com.karaoke.backend.service.PlayerAuthService;
import com.karaoke.backend.service.PlayerPresenceRegistry;
import com.karaoke.backend.service.RateLimitService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/friends")
public class FriendController {

    private static final int READ_LIMIT = 90;
    private static final int ACTION_LIMIT = 30;
    private static final long WINDOW_MILLIS = 60_000L;

    public record SendFriendRequestBody(String targetPlayerId) {
    }

    public record InviteRoomBody(String targetPlayerId, String roomId) {
    }

    private final FriendshipService friendshipService;
    private final PlayerAuthService playerAuthService;
    private final RateLimitService rateLimitService;
    private final ClientIpResolver clientIpResolver;

    public FriendController(
            FriendshipService friendshipService,
            PlayerAuthService playerAuthService,
            RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver) {
        this.friendshipService = friendshipService;
        this.playerAuthService = playerAuthService;
        this.rateLimitService = rateLimitService;
        this.clientIpResolver = clientIpResolver;
    }

    @GetMapping
    public FriendshipService.FriendsDashboardDto dashboard(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            HttpServletRequest request) {
        enforceRateLimit(request, "friends-dashboard", READ_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        return friendshipService.getDashboard(player.getId());
    }

    @GetMapping("/search")
    public List<FriendshipService.PlayerSearchItemDto> search(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestParam(value = "q", defaultValue = "") String q,
            HttpServletRequest request) {
        enforceRateLimit(request, "friends-search", READ_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        return friendshipService.searchPlayers(player.getId(), q);
    }

    @PostMapping("/request")
    public FriendshipService.FriendRequestDto sendRequest(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) SendFriendRequestBody body,
            HttpServletRequest request) {
        enforceRateLimit(request, "friends-request", ACTION_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        return friendshipService.sendFriendRequest(player.getId(), body != null ? body.targetPlayerId() : null);
    }

    @PostMapping("/accept/{friendshipId}")
    public FriendshipService.FriendSummaryDto accept(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable Long friendshipId,
            HttpServletRequest request) {
        enforceRateLimit(request, "friends-accept", ACTION_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        return friendshipService.acceptFriendRequest(player.getId(), friendshipId);
    }

    @PostMapping("/decline/{friendshipId}")
    public Map<String, Boolean> decline(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable Long friendshipId,
            HttpServletRequest request) {
        enforceRateLimit(request, "friends-decline", ACTION_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        friendshipService.declineOrCancelRequest(player.getId(), friendshipId);
        return Map.of("ok", true);
    }

    @DeleteMapping("/{targetPlayerId}")
    public Map<String, Boolean> remove(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable String targetPlayerId,
            HttpServletRequest request) {
        enforceRateLimit(request, "friends-remove", ACTION_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        friendshipService.removeFriend(player.getId(), targetPlayerId);
        return Map.of("ok", true);
    }

    @PostMapping("/block/{targetPlayerId}")
    public Map<String, Boolean> block(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable String targetPlayerId,
            HttpServletRequest request) {
        enforceRateLimit(request, "friends-block", ACTION_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        friendshipService.blockPlayer(player.getId(), targetPlayerId);
        return Map.of("ok", true);
    }

    @DeleteMapping("/block/{targetPlayerId}")
    public Map<String, Boolean> unblock(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable String targetPlayerId,
            HttpServletRequest request) {
        enforceRateLimit(request, "friends-unblock", ACTION_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        friendshipService.unblockPlayer(player.getId(), targetPlayerId);
        return Map.of("ok", true);
    }

    @PostMapping("/invite")
    public PlayerPresenceRegistry.PendingRoomInvite invite(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) InviteRoomBody body,
            HttpServletRequest request) {
        enforceRateLimit(request, "friends-invite", ACTION_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        return friendshipService.inviteFriendToRoom(
                player.getId(),
                body != null ? body.targetPlayerId() : null,
                body != null ? body.roomId() : null);
    }

    @DeleteMapping("/invites/{inviteId}")
    public Map<String, Boolean> dismissInvite(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @PathVariable String inviteId,
            HttpServletRequest request) {
        enforceRateLimit(request, "friends-dismiss-invite", ACTION_LIMIT);
        PlayerAccountEntity player = playerAuthService.requirePlayer(authHeader);
        friendshipService.dismissInvite(player.getId(), inviteId);
        return Map.of("ok", true);
    }

    private void enforceRateLimit(HttpServletRequest request, String action, int limit) {
        String key = action + ":" + clientIpResolver.resolve(request);
        RateLimitService.Decision decision = rateLimitService.check(key, limit, WINDOW_MILLIS);
        if (!decision.allowed()) {
            throw AppException.tooManyRequests("RATE_LIMITED", decision.retryAfterSeconds());
        }
    }
}
