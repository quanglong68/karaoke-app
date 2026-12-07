package com.karaoke.backend.service;

import com.karaoke.backend.config.WebSocketSessionRegistry;
import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.GameSettings;
import com.karaoke.backend.model.GameState;
import com.karaoke.backend.model.Room;
import com.karaoke.backend.model.RoomJoinResponse;
import com.karaoke.backend.model.RoomView;
import com.karaoke.backend.model.User;
import com.karaoke.backend.persistence.SupporterPassEntity;
import com.karaoke.backend.persistence.SupporterPassRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

@Service
public class RoomService {
    private static final Logger log = LoggerFactory.getLogger(RoomService.class);

    private static final int MAX_NAME_LENGTH = 24;
    private static final int MAX_ROOM_NAME_LENGTH = 32;
    private static final int MAX_ACTIVE_ROOMS = 500;
    private static final long ROOM_TTL_MILLIS = 6 * 60 * 60 * 1000L;
    private static final long ORPHAN_ROOM_MILLIS = 90_000L;

    private final Map<String, Room> rooms = new ConcurrentHashMap<>();
    private final List<Consumer<String>> roomRemovalListeners = new CopyOnWriteArrayList<>();
    private final SessionService sessionService;
    private final PresenceRegistry presenceRegistry;
    private final WebSocketSessionRegistry webSocketSessionRegistry;
    private final GameConfigService gameConfigService;
    private final SupporterPassRepository supporterPassRepository;

    public RoomService(SessionService sessionService, PresenceRegistry presenceRegistry,
            WebSocketSessionRegistry webSocketSessionRegistry, GameConfigService gameConfigService) {
        this(sessionService, presenceRegistry, webSocketSessionRegistry, gameConfigService, null);
    }

    @Autowired
    public RoomService(SessionService sessionService, PresenceRegistry presenceRegistry,
            WebSocketSessionRegistry webSocketSessionRegistry, GameConfigService gameConfigService,
            SupporterPassRepository supporterPassRepository) {
        this.sessionService = sessionService;
        this.presenceRegistry = presenceRegistry;
        this.webSocketSessionRegistry = webSocketSessionRegistry;
        this.gameConfigService = gameConfigService;
        this.supporterPassRepository = supporterPassRepository;
    }

    public void addRoomRemovalListener(Consumer<String> listener) {
        if (listener != null) {
            roomRemovalListeners.add(listener);
        }
    }

    public RoomJoinResponse createRoom(String roomName, String userName) {
        return createRoom(roomName, userName, null, null, null);
    }

    public RoomJoinResponse createRoom(
            String roomName,
            String userName,
            String passCode,
            Integer customMaxRounds,
            Integer customBuzzerSeconds) {
        if (rooms.size() >= MAX_ACTIVE_ROOMS) {
            throw AppException.unavailable("ROOM_CAPACITY_REACHED");
        }
        String safeRoomName = sanitizeName(roomName, "ROOM_NAME_INVALID", MAX_ROOM_NAME_LENGTH);
        String safeUserName = sanitizeName(userName, "USER_NAME_INVALID", MAX_NAME_LENGTH);

        GameSettings settings = gameConfigService.current();
        SupporterPassEntity activePass = findValidPass(passCode).orElse(null);
        boolean isPartyPass = activePass != null && SupportPaymentService.isRoomHostPass(activePass.getPassType());
        String badge = badgeForPass(activePass);

        if (isPartyPass) {
            GameConfigService.PartyPassConfig partyCfg = gameConfigService.partyPassConfig();
            int rounds = customMaxRounds != null ? Math.max(3, Math.min(10, customMaxRounds)) : settings.maxRounds();
            int buzzer = customBuzzerSeconds != null ? Math.max(3, Math.min(10, customBuzzerSeconds)) : settings.buzzerSeconds();
            settings = new GameSettings(
                    rounds,
                    Math.max(settings.maxPlayers(), partyCfg.maxPlayers()),
                    buzzer,
                    settings.countdownSeconds(),
                    settings.performanceSeconds(),
                    settings.minPerformanceSeconds(),
                    settings.evaluationSeconds(),
                    settings.nextPhaseDelaySeconds(),
                    settings.endGameDelaySeconds(),
                    settings.successScore(),
                    settings.lyricsWeight()
            );
        }

        Room room = new Room();
        room.setRoomId(generateRoomId());
        room.setRoomName(safeRoomName);
        room.setGameState(GameState.LOBBY);
        room.setSettings(settings);
        room.setVipRoom(isPartyPass);

        User user = new User(generateUserId(room), safeUserName, 0, true, true, badge);
        room.addUser(user);
        rooms.put(room.getRoomId(), room);

        String token = sessionService.issue(room.getRoomId(), user.getUserId());
        log.info("Room created: {} (vipRoom={})", room.getRoomId(), isPartyPass);
        return new RoomJoinResponse(RoomView.from(room), user, token, room.getSettings());
    }

    public RoomJoinResponse joinRoom(String roomId, String userName) {
        return joinRoom(roomId, userName, null);
    }

    public RoomJoinResponse joinRoom(String roomId, String userName, String passCode) {
        String safeUserName = sanitizeName(userName, "USER_NAME_INVALID", MAX_NAME_LENGTH);
        Room room = requireRoom(roomId);
        SupporterPassEntity activePass = findValidPass(passCode).orElse(null);
        String badge = badgeForPass(activePass);

        User user;
        synchronized (room) {
            if (room.getGameState() != GameState.LOBBY) {
                throw AppException.conflict("ROOM_PLAYING");
            }
            if (room.getUsers().size() >= room.settingsOrDefault().maxPlayers()) {
                throw AppException.conflict("ROOM_FULL");
            }
            user = new User(generateUserId(room), safeUserName, 0, false, false, badge);
            room.addUser(user);
        }

        String token = sessionService.issue(room.getRoomId(), user.getUserId());
        return new RoomJoinResponse(RoomView.from(room), user, token, room.settingsOrDefault());
    }

    private static String badgeForPass(SupporterPassEntity activePass) {
        if (activePass == null) {
            return "NONE";
        }
        if ("PREMIUM".equals(activePass.getPassType())) {
            return "PREMIUM";
        }
        return "PARTY_PASS".equals(activePass.getPassType()) ? "VIP_HOST" : "SUPPORTER";
    }

    private Optional<SupporterPassEntity> findValidPass(String rawPassCode) {
        if (supporterPassRepository == null || rawPassCode == null || rawPassCode.isBlank()) {
            return Optional.empty();
        }
        return supporterPassRepository.findByPassCodeIgnoreCaseAndExpiresAtAfter(
                rawPassCode.trim(), OffsetDateTime.now());
    }

    public RoomJoinResponse rejoin(String sessionToken) {
        SessionService.SessionInfo info = requireSession(sessionToken);
        Room room = rooms.get(info.roomId());
        if (room == null) {
            sessionService.revoke(sessionToken);
            throw AppException.notFound("ROOM_NOT_FOUND");
        }
        User user = room.getUserById(info.userId());
        if (user == null) {
            sessionService.revoke(sessionToken);
            throw AppException.unauthorized("SESSION_INVALID");
        }
        room.touch();
        return new RoomJoinResponse(RoomView.from(room), user, sessionToken, room.settingsOrDefault());
    }

    public SessionService.SessionInfo requireSession(String sessionToken) {
        SessionService.SessionInfo info = sessionService.validate(sessionToken);
        if (info == null) {
            throw AppException.unauthorized("SESSION_INVALID");
        }
        return info;
    }

    public Room getRoom(String roomId) {
        return roomId == null ? null : rooms.get(roomId);
    }

    public Room requireRoom(String roomId) {
        Room room = getRoom(roomId);
        if (room == null) {
            throw AppException.notFound("ROOM_NOT_FOUND");
        }
        return room;
    }

    public List<RoomView> listRooms() {
        return rooms.values().stream()
                .map(RoomView::summary)
                .toList();
    }

    public void touch(String roomId) {
        Room room = getRoom(roomId);
        if (room != null) {
            room.touch();
        }
    }

    public boolean leaveRoom(String roomId, String userId) {
        Room room = getRoom(roomId);
        if (room == null) {
            return false;
        }
        boolean removed = false;
        boolean wasPerformer = false;
        synchronized (room) {
            User leavingUser = room.getUserById(userId);
            if (leavingUser == null) {
                return false;
            }
            wasPerformer = room.getCurrentPerformanceUser() != null
                    && room.getCurrentPerformanceUser().getUserId().equals(userId);
            room.getUsers().removeIf(user -> user.getUserId().equals(userId));
            room.getBuzzerCount().remove(userId);
            room.getBuzzerLastClickAt().remove(userId);
            if (wasPerformer) {
                room.setCurrentPerformanceUser(null);
            }
            if (room.getUsers().isEmpty()) {
                removed = true;
            } else {
                if (leavingUser.isHost()) {
                    User newHost = room.getUsers().get(0);
                    newHost.setHost(true);
                    newHost.setReady(true);
                }
                room.touch();
            }
        }
        if (removed) {
            rooms.remove(roomId, room);
            notifyRoomRemoved(roomId);
        }
        return wasPerformer;
    }

    private void notifyRoomRemoved(String roomId) {
        for (Consumer<String> listener : roomRemovalListeners) {
            try {
                listener.accept(roomId);
            } catch (RuntimeException exception) {
                log.warn("Room removal listener failed for {}", roomId, exception);
            }
        }
    }

    public Room renameUser(String roomId, String userId, String newName) {
        String safeName = sanitizeName(newName, "USER_NAME_INVALID", MAX_NAME_LENGTH);
        Room room = getRoom(roomId);
        if (room == null) {
            return null;
        }
        User user = room.getUserById(userId);
        if (user != null) {
            user.setUserName(safeName);
            room.touch();
        }
        return room;
    }

    public void revokeUserSessions(String roomId, String userId) {
        sessionService.revokeUser(roomId, userId);
        // A revoked member must not keep sending or receiving on its still-open socket.
        webSocketSessionRegistry.closeSessions(presenceRegistry.removeUserSessions(roomId, userId));
    }

    /**
     * Revokes tokens and presence immediately while returning the open WebSocket
     * session IDs so the caller can flush a final notice (e.g. KICK_PLAYER) before
     * forcibly closing the sockets.
     */
    public List<String> detachUserSessions(String roomId, String userId) {
        sessionService.revokeUser(roomId, userId);
        return presenceRegistry.removeUserSessions(roomId, userId);
    }

    public void closeWebSocketSessions(List<String> sessionIds) {
        if (sessionIds != null && !sessionIds.isEmpty()) {
            webSocketSessionRegistry.closeSessions(sessionIds);
        }
    }

    @Scheduled(fixedDelay = 60_000)
    public void cleanupStaleRooms() {
        long now = System.currentTimeMillis();
        List<String> removedRoomIds = new ArrayList<>();
        rooms.entrySet().removeIf(entry -> {
            Room room = entry.getValue();
            boolean empty = room.getUsers().isEmpty();
            boolean stale = now - room.getLastActivityEpoch() > ROOM_TTL_MILLIS;
            boolean orphan = now - room.getLastActivityEpoch() > ORPHAN_ROOM_MILLIS
                    && !presenceRegistry.hasRoomPresence(entry.getKey());
            if (!empty && !stale && !orphan) {
                return false;
            }
            room.getUsers().forEach(user -> revokeUserSessions(entry.getKey(), user.getUserId()));
            removedRoomIds.add(entry.getKey());
            log.info("Room evicted: {}", entry.getKey());
            return true;
        });
        removedRoomIds.forEach(this::notifyRoomRemoved);
    }

    private String generateRoomId() {
        String roomId;
        do {
            roomId = UUID.randomUUID().toString().substring(0, 8);
        } while (rooms.containsKey(roomId));
        return roomId;
    }

    private String generateUserId(Room room) {
        String userId;
        do {
            userId = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        } while (room.getUserById(userId) != null);
        return userId;
    }

    private String sanitizeName(String value, String errorCode, int maxLength) {
        if (value == null) {
            throw AppException.badRequest(errorCode);
        }
        String trimmed = value.trim();
        if (trimmed.isEmpty() || trimmed.length() > maxLength) {
            throw AppException.badRequest(errorCode);
        }
        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);
            if (Character.isISOControl(c)) {
                throw AppException.badRequest(errorCode);
            }
        }
        return trimmed;
    }
}
