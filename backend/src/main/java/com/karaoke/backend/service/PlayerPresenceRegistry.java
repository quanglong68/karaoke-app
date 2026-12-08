package com.karaoke.backend.service;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class PlayerPresenceRegistry {

    private static final long INVITE_TTL_MS = 5 * 60 * 1000L;

    public record PlayerStatus(
            boolean online,
            String roomId,
            String roomName) {
        public static final PlayerStatus OFFLINE = new PlayerStatus(false, null, null);
    }

    public record PendingRoomInvite(
            String inviteId,
            String fromPlayerId,
            String fromDisplayName,
            String fromAvatarUrl,
            String toPlayerId,
            String roomId,
            String roomName,
            long createdAtEpochMs,
            long expiresAtEpochMs) {
    }

    private record SessionEntry(String playerId, String roomId, String roomName) {
    }

    private final Map<String, SessionEntry> sessionsById = new ConcurrentHashMap<>();
    private final Map<String, Set<String>> sessionIdsByPlayer = new ConcurrentHashMap<>();
    private final Map<String, String> playerRoomId = new ConcurrentHashMap<>();
    private final Map<String, String> playerRoomName = new ConcurrentHashMap<>();
    private final Map<String, List<PendingRoomInvite>> invitesByRecipient = new ConcurrentHashMap<>();

    public void registerSession(String sessionId, String playerId, String roomId, String roomName) {
        if (sessionId == null || playerId == null) return;
        sessionsById.put(sessionId, new SessionEntry(playerId, roomId, roomName));
        sessionIdsByPlayer.computeIfAbsent(playerId, k -> ConcurrentHashMap.newKeySet()).add(sessionId);
        if (roomId != null && !roomId.isBlank()) {
            playerRoomId.put(playerId, roomId);
            if (roomName != null) {
                playerRoomName.put(playerId, roomName);
            }
        }
    }

    public String unregisterSession(String sessionId) {
        if (sessionId == null) return null;
        SessionEntry removed = sessionsById.remove(sessionId);
        if (removed == null) return null;
        Set<String> set = sessionIdsByPlayer.get(removed.playerId());
        if (set != null) {
            set.remove(sessionId);
            if (set.isEmpty()) {
                sessionIdsByPlayer.remove(removed.playerId(), set);
                playerRoomId.remove(removed.playerId());
                playerRoomName.remove(removed.playerId());
            } else if (removed.roomId() != null) {
                boolean stillInRoom = set.stream()
                        .map(sessionsById::get)
                        .filter(Objects::nonNull)
                        .anyMatch(e -> removed.roomId().equals(e.roomId()));
                if (!stillInRoom) {
                    playerRoomId.remove(removed.playerId(), removed.roomId());
                    playerRoomName.remove(removed.playerId());
                }
            }
        }
        return removed.playerId();
    }

    public String getPlayerIdForSession(String sessionId) {
        if (sessionId == null) return null;
        SessionEntry entry = sessionsById.get(sessionId);
        return entry != null ? entry.playerId() : null;
    }

    public int countPlayerSessions(String playerId, String excludedSessionId) {
        Set<String> set = sessionIdsByPlayer.get(playerId);
        if (set == null) return 0;
        int count = 0;
        for (String id : set) {
            if (!id.equals(excludedSessionId)) count++;
        }
        return count;
    }

    public void markPlayerInRoom(String playerId, String roomId, String roomName) {
        if (playerId == null || roomId == null) return;
        playerRoomId.put(playerId, roomId);
        if (roomName != null) {
            playerRoomName.put(playerId, roomName);
        }
    }

    public void clearPlayerRoom(String playerId, String roomId) {
        if (playerId == null) return;
        if (roomId == null || roomId.equals(playerRoomId.get(playerId))) {
            playerRoomId.remove(playerId);
            playerRoomName.remove(playerId);
        }
    }

    public PlayerStatus getStatus(String playerId) {
        if (playerId == null) return PlayerStatus.OFFLINE;
        Set<String> set = sessionIdsByPlayer.get(playerId);
        String roomId = playerRoomId.get(playerId);
        boolean online = (set != null && !set.isEmpty()) || roomId != null;
        if (!online) return PlayerStatus.OFFLINE;
        return new PlayerStatus(true, roomId, roomId != null ? playerRoomName.get(playerId) : null);
    }

    public PendingRoomInvite createInvite(
            String fromPlayerId,
            String fromDisplayName,
            String fromAvatarUrl,
            String toPlayerId,
            String roomId,
            String roomName) {
        long now = Instant.now().toEpochMilli();
        PendingRoomInvite invite = new PendingRoomInvite(
                UUID.randomUUID().toString(),
                fromPlayerId,
                fromDisplayName,
                fromAvatarUrl,
                toPlayerId,
                roomId,
                roomName,
                now,
                now + INVITE_TTL_MS
        );
        invitesByRecipient.compute(toPlayerId, (k, list) -> {
            List<PendingRoomInvite> next = new ArrayList<>();
            if (list != null) {
                for (PendingRoomInvite item : list) {
                    if (item.expiresAtEpochMs() > now
                            && !(item.fromPlayerId().equals(fromPlayerId) && item.roomId().equals(roomId))) {
                        next.add(item);
                    }
                }
            }
            next.add(invite);
            return next;
        });
        return invite;
    }

    public List<PendingRoomInvite> getPendingInvites(String playerId) {
        long now = Instant.now().toEpochMilli();
        List<PendingRoomInvite> list = invitesByRecipient.get(playerId);
        if (list == null || list.isEmpty()) return List.of();
        List<PendingRoomInvite> active = list.stream()
                .filter(i -> i.expiresAtEpochMs() > now)
                .toList();
        if (active.size() != list.size()) {
            if (active.isEmpty()) {
                invitesByRecipient.remove(playerId);
            } else {
                invitesByRecipient.put(playerId, new ArrayList<>(active));
            }
        }
        return active;
    }

    public void dismissInvite(String playerId, String inviteId) {
        if (playerId == null || inviteId == null) return;
        invitesByRecipient.computeIfPresent(playerId, (k, list) -> {
            List<PendingRoomInvite> next = list.stream()
                    .filter(i -> !inviteId.equals(i.inviteId()))
                    .toList();
            return next.isEmpty() ? null : new ArrayList<>(next);
        });
    }

    public void clearInvitesBetween(String a, String b) {
        invitesByRecipient.computeIfPresent(a, (k, list) -> {
            List<PendingRoomInvite> next = list.stream().filter(i -> !i.fromPlayerId().equals(b)).toList();
            return next.isEmpty() ? null : new ArrayList<>(next);
        });
        invitesByRecipient.computeIfPresent(b, (k, list) -> {
            List<PendingRoomInvite> next = list.stream().filter(i -> !i.fromPlayerId().equals(a)).toList();
            return next.isEmpty() ? null : new ArrayList<>(next);
        });
    }
}
