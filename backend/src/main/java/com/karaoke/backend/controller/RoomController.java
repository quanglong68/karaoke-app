package com.karaoke.backend.controller;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.RoomJoinResponse;
import com.karaoke.backend.model.RoomView;
import com.karaoke.backend.persistence.PlayerAccountEntity;
import com.karaoke.backend.service.ClientIpResolver;
import com.karaoke.backend.service.GameService;
import com.karaoke.backend.service.PlayerAuthService;
import com.karaoke.backend.service.RateLimitService;
import com.karaoke.backend.service.RoomService;
import com.karaoke.backend.service.SessionService;
import com.karaoke.backend.service.TurnCredentialService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/rooms")
public class RoomController {
    private static final int CREATE_LIMIT = 10;
    private static final int JOIN_LIMIT = 30;
    private static final int REJOIN_LIMIT = 30;
    private static final int SYNC_IDENTITY_LIMIT = 30;
    private static final int LEAVE_LIMIT = 30;
    private static final int LIST_LIMIT = 120;
    private static final int ICE_LIMIT = 60;
    private static final long WINDOW_MILLIS = 60_000L;

    public record CreateRoomRequest(
            String roomName,
            String userName,
            String passCode,
            Integer customMaxRounds,
            Integer customBuzzerSeconds) {
        public CreateRoomRequest(String roomName, String userName) {
            this(roomName, userName, null, null, null);
        }
    }

    public record JoinRoomRequest(String roomId, String userName, String passCode) {
        public JoinRoomRequest(String roomId, String userName) {
            this(roomId, userName, null);
        }
    }

    private final RoomService roomService;
    private final GameService gameService;
    private final RateLimitService rateLimitService;
    private final ClientIpResolver clientIpResolver;
    private final TurnCredentialService turnCredentialService;
    private final PlayerAuthService playerAuthService;

    public RoomController(RoomService roomService, GameService gameService, RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver) {
        this(roomService, gameService, rateLimitService, clientIpResolver, new TurnCredentialService("", "", 43200), null);
    }

    public RoomController(RoomService roomService, GameService gameService, RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver, TurnCredentialService turnCredentialService) {
        this(roomService, gameService, rateLimitService, clientIpResolver, turnCredentialService, null);
    }

    @Autowired
    public RoomController(RoomService roomService, GameService gameService, RateLimitService rateLimitService,
            ClientIpResolver clientIpResolver, TurnCredentialService turnCredentialService,
            PlayerAuthService playerAuthService) {
        this.roomService = roomService;
        this.gameService = gameService;
        this.rateLimitService = rateLimitService;
        this.clientIpResolver = clientIpResolver;
        this.turnCredentialService = turnCredentialService;
        this.playerAuthService = playerAuthService;
    }

    @GetMapping("/ice-servers")
    public List<TurnCredentialService.IceServerConfig> getIceServers(HttpServletRequest request) {
        enforceRateLimit(request, "ice", ICE_LIMIT);
        return turnCredentialService.buildIceServers();
    }

    @PostMapping("/create")
    public RoomJoinResponse createRoom(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) CreateRoomRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "create", CREATE_LIMIT);
        if (body == null) {
            throw AppException.badRequest("INVALID_ROOM_REQUEST");
        }
        PlayerAccountEntity account = playerAuthService == null
                ? null
                : playerAuthService.authenticateHeader(authHeader).orElse(null);
        RoomJoinResponse response = roomService.createRoom(
                body.roomName(),
                body.userName(),
                body.passCode(),
                body.customMaxRounds(),
                body.customBuzzerSeconds(),
                account);
        gameService.lobbyPhase(response.getRoom().roomId());
        return response;
    }

    @GetMapping("/list")
    public List<RoomView> listRooms(HttpServletRequest request) {
        enforceRateLimit(request, "list", LIST_LIMIT);
        return roomService.listRooms();
    }

    @PostMapping("/join")
    public RoomJoinResponse joinRoom(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) JoinRoomRequest body,
            HttpServletRequest request) {
        enforceRateLimit(request, "join", JOIN_LIMIT);
        if (body == null) {
            throw AppException.badRequest("INVALID_ROOM_REQUEST");
        }
        PlayerAccountEntity account = playerAuthService == null
                ? null
                : playerAuthService.authenticateHeader(authHeader).orElse(null);
        RoomJoinResponse response = roomService.joinRoom(body.roomId(), body.userName(), body.passCode(), account);
        String canonicalRoomId = response.getRoom().roomId();
        gameService.notifyRoomUpdate(canonicalRoomId);
        gameService.lobbyPhase(canonicalRoomId);
        return response;
    }

    @PostMapping("/rejoin")
    public RoomJoinResponse rejoin(
            @RequestHeader(value = "X-Session-Token", required = false) String sessionToken,
            HttpServletRequest request) {
        enforceRateLimit(request, "rejoin", REJOIN_LIMIT);
        return roomService.rejoin(sessionToken);
    }

    @PostMapping("/sync-identity")
    public RoomJoinResponse syncIdentity(
            @RequestHeader(value = "X-Session-Token", required = false) String sessionToken,
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            HttpServletRequest request) {
        enforceRateLimit(request, "sync-identity", SYNC_IDENTITY_LIMIT);
        SessionService.SessionInfo info = roomService.requireSession(sessionToken);
        PlayerAccountEntity account = playerAuthService == null
                ? null
                : playerAuthService.authenticateHeader(authHeader).orElse(null);
        if (account == null) {
            throw AppException.unauthorized("AUTH_REQUIRED");
        }
        RoomJoinResponse response = roomService.syncUserIdentity(info.roomId(), info.userId(), sessionToken, account);
        String canonicalRoomId = response.getRoom().roomId();
        gameService.notifyRoomUpdate(canonicalRoomId);
        if (response.getRoom().gameState() == com.karaoke.backend.model.GameState.LOBBY) {
            gameService.lobbyPhase(canonicalRoomId);
        }
        return response;
    }

    @PostMapping("/leave")
    public void leaveRoom(
            @RequestHeader(value = "X-Session-Token", required = false) String sessionToken,
            HttpServletRequest request) {
        enforceRateLimit(request, "leave", LEAVE_LIMIT);
        SessionService.SessionInfo info = roomService.requireSession(sessionToken);
        gameService.handleUserLeave(info.roomId(), info.userId());
    }

    private void enforceRateLimit(HttpServletRequest request, String action, int limit) {
        String key = action + ":" + clientIpResolver.resolve(request);
        RateLimitService.Decision decision = rateLimitService.check(key, limit, WINDOW_MILLIS);
        if (!decision.allowed()) {
            throw AppException.tooManyRequests("RATE_LIMITED", decision.retryAfterSeconds());
        }
    }
}
