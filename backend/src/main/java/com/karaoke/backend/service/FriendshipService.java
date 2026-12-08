package com.karaoke.backend.service;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.GameState;
import com.karaoke.backend.model.Room;
import com.karaoke.backend.persistence.FriendshipEntity;
import com.karaoke.backend.persistence.FriendshipRepository;
import com.karaoke.backend.persistence.PlayerAccountEntity;
import com.karaoke.backend.persistence.PlayerAccountRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.*;

@Service
public class FriendshipService {

    public static final String STATUS_PENDING = "PENDING";
    public static final String STATUS_ACCEPTED = "ACCEPTED";
    public static final String STATUS_BLOCKED = "BLOCKED";

    public record FriendSummaryDto(
            String playerId,
            String username,
            String displayName,
            String avatarUrl,
            String bio,
            String playerTag,
            boolean vipActive,
            boolean isPremium,
            boolean online,
            String currentRoomId,
            String currentRoomName) {
    }

    public record FriendRequestDto(
            Long friendshipId,
            String direction, // INCOMING | OUTGOING
            FriendSummaryDto player,
            OffsetDateTime createdAt) {
    }

    public record PlayerSearchItemDto(
            String playerId,
            String username,
            String displayName,
            String avatarUrl,
            String bio,
            String playerTag,
            boolean vipActive,
            boolean isPremium,
            boolean online,
            String relationStatus, // NONE | FRIEND | PENDING_OUT | PENDING_IN
            Long friendshipId) {
    }

    public record FriendsDashboardDto(
            List<FriendSummaryDto> friends,
            List<FriendRequestDto> incomingRequests,
            List<FriendRequestDto> outgoingRequests,
            List<FriendSummaryDto> blocked,
            List<PlayerPresenceRegistry.PendingRoomInvite> pendingInvites) {
    }

    public record PlayerNotificationEvent(
            String type, // FRIEND_REQUEST | FRIEND_ACCEPTED | ROOM_INVITE
            Object payload) {
    }

    private final FriendshipRepository friendshipRepository;
    private final PlayerAccountRepository accountRepository;
    private final PlayerPresenceRegistry presenceRegistry;
    private final RoomService roomService;
    private final SimpMessagingTemplate messagingTemplate;

    public FriendshipService(
            FriendshipRepository friendshipRepository,
            PlayerAccountRepository accountRepository,
            PlayerPresenceRegistry presenceRegistry,
            RoomService roomService,
            SimpMessagingTemplate messagingTemplate) {
        this.friendshipRepository = friendshipRepository;
        this.accountRepository = accountRepository;
        this.presenceRegistry = presenceRegistry;
        this.roomService = roomService;
        this.messagingTemplate = messagingTemplate;
    }

    @Transactional(readOnly = true)
    public FriendsDashboardDto getDashboard(String selfId) {
        List<FriendshipEntity> all = friendshipRepository.findAllInvolving(selfId);
        Set<String> otherIds = new HashSet<>();
        for (FriendshipEntity f : all) {
            otherIds.add(otherId(f, selfId));
        }

        Map<String, PlayerAccountEntity> accountsById = new HashMap<>();
        if (!otherIds.isEmpty()) {
            for (PlayerAccountEntity acc : accountRepository.findAllById(otherIds)) {
                accountsById.put(acc.getId(), acc);
            }
        }

        List<FriendSummaryDto> friends = new ArrayList<>();
        List<FriendRequestDto> incoming = new ArrayList<>();
        List<FriendRequestDto> outgoing = new ArrayList<>();
        List<FriendSummaryDto> blocked = new ArrayList<>();

        for (FriendshipEntity f : all) {
            String otherId = otherId(f, selfId);
            PlayerAccountEntity other = accountsById.get(otherId);
            if (other == null) continue;

            if (STATUS_ACCEPTED.equals(f.getStatus())) {
                friends.add(toSummary(other, true));
            } else if (STATUS_PENDING.equals(f.getStatus())) {
                boolean isIncoming = selfId.equals(f.getAddresseeId());
                FriendRequestDto req = new FriendRequestDto(
                        f.getId(),
                        isIncoming ? "INCOMING" : "OUTGOING",
                        toSummary(other, false),
                        f.getCreatedAt()
                );
                if (isIncoming) {
                    incoming.add(req);
                } else {
                    outgoing.add(req);
                }
            } else if (STATUS_BLOCKED.equals(f.getStatus()) && selfId.equals(f.getRequesterId())) {
                blocked.add(toSummary(other, false));
            }
        }

        friends.sort((a, b) -> {
            int cmpOnline = Boolean.compare(b.online(), a.online());
            if (cmpOnline != 0) return cmpOnline;
            return a.displayName().compareToIgnoreCase(b.displayName());
        });

        List<PlayerPresenceRegistry.PendingRoomInvite> invites = presenceRegistry.getPendingInvites(selfId)
                .stream()
                .filter(inv -> roomService.getRoom(inv.roomId()) != null)
                .toList();

        return new FriendsDashboardDto(friends, incoming, outgoing, blocked, invites);
    }

    @Transactional(readOnly = true)
    public List<PlayerSearchItemDto> searchPlayers(String selfId, String rawQuery) {
        String q = rawQuery == null ? "" : rawQuery.trim();
        if (q.startsWith("#")) {
            q = q.substring(1).trim();
        }
        if (q.length() < 2) {
            throw AppException.badRequest("SEARCH_QUERY_TOO_SHORT");
        }
        if (q.length() > 40) {
            q = q.substring(0, 40);
        }

        List<PlayerAccountEntity> matches = accountRepository.searchPlayers(selfId, q, PageRequest.of(0, 20));
        if (matches.isEmpty()) {
            return List.of();
        }

        Map<String, FriendshipEntity> relations = new HashMap<>();
        for (FriendshipEntity f : friendshipRepository.findAllInvolving(selfId)) {
            relations.put(otherId(f, selfId), f);
        }

        List<PlayerSearchItemDto> results = new ArrayList<>();
        for (PlayerAccountEntity acc : matches) {
            FriendshipEntity rel = relations.get(acc.getId());
            if (rel != null && STATUS_BLOCKED.equals(rel.getStatus())) {
                continue; // Hide blocked players in either direction
            }
            String status = "NONE";
            Long friendshipId = null;
            if (rel != null) {
                friendshipId = rel.getId();
                if (STATUS_ACCEPTED.equals(rel.getStatus())) {
                    status = "FRIEND";
                } else if (STATUS_PENDING.equals(rel.getStatus())) {
                    status = selfId.equals(rel.getRequesterId()) ? "PENDING_OUT" : "PENDING_IN";
                }
            }
            PlayerPresenceRegistry.PlayerStatus presence = presenceRegistry.getStatus(acc.getId());
            results.add(new PlayerSearchItemDto(
                    acc.getId(),
                    acc.getUsername(),
                    acc.getDisplayName(),
                    acc.getAvatarUrl(),
                    acc.getBio() == null ? "" : acc.getBio(),
                    acc.getPlayerTag(),
                    PlayerAuthService.isVipActive(acc),
                    acc.isPremium(),
                    presence.online(),
                    status,
                    friendshipId
            ));
        }
        return results;
    }

    @Transactional
    public FriendRequestDto sendFriendRequest(String selfId, String targetPlayerId) {
        if (targetPlayerId == null || targetPlayerId.isBlank()) {
            throw AppException.forbidden("GUEST_NOT_ALLOWED");
        }
        String targetId = targetPlayerId.trim();
        if (selfId.equals(targetId)) {
            throw AppException.badRequest("CANNOT_FRIEND_SELF");
        }

        PlayerAccountEntity self = accountRepository.findById(selfId)
                .orElseThrow(() -> AppException.unauthorized("AUTH_REQUIRED"));
        PlayerAccountEntity target = accountRepository.findById(targetId)
                .orElseThrow(() -> AppException.notFound("PLAYER_NOT_FOUND"));

        String pairKey = FriendshipEntity.canonicalPairKey(selfId, targetId);
        Optional<FriendshipEntity> existingOpt = friendshipRepository.findByPairKey(pairKey);
        OffsetDateTime now = OffsetDateTime.now();

        if (existingOpt.isPresent()) {
            FriendshipEntity existing = existingOpt.get();
            if (STATUS_BLOCKED.equals(existing.getStatus())) {
                throw AppException.forbidden("PLAYER_BLOCKED");
            }
            if (STATUS_ACCEPTED.equals(existing.getStatus())) {
                throw AppException.conflict("ALREADY_FRIENDS");
            }
            // If target already requested us, auto-accept seamlessly!
            if (STATUS_PENDING.equals(existing.getStatus()) && selfId.equals(existing.getAddresseeId())) {
                existing.setStatus(STATUS_ACCEPTED);
                existing.setUpdatedAt(now);
                friendshipRepository.save(existing);
                pushToPlayer(targetId, "FRIEND_ACCEPTED", toSummary(self, true));
                return new FriendRequestDto(existing.getId(), "ACCEPTED", toSummary(target, true), existing.getCreatedAt());
            }
            throw AppException.conflict("REQUEST_EXISTS");
        }

        FriendshipEntity created = new FriendshipEntity();
        created.setPairKey(pairKey);
        created.setRequesterId(selfId);
        created.setAddresseeId(targetId);
        created.setStatus(STATUS_PENDING);
        created.setCreatedAt(now);
        created.setUpdatedAt(now);
        friendshipRepository.save(created);

        FriendRequestDto incomingForTarget = new FriendRequestDto(
                created.getId(), "INCOMING", toSummary(self, false), created.getCreatedAt());
        pushToPlayer(targetId, "FRIEND_REQUEST", incomingForTarget);

        return new FriendRequestDto(created.getId(), "OUTGOING", toSummary(target, false), created.getCreatedAt());
    }

    @Transactional
    public FriendSummaryDto acceptFriendRequest(String selfId, Long friendshipId) {
        FriendshipEntity entity = friendshipRepository.findById(friendshipId)
                .orElseThrow(() -> AppException.notFound("REQUEST_NOT_FOUND"));
        if (!STATUS_PENDING.equals(entity.getStatus())) {
            throw AppException.conflict("REQUEST_NOT_FOUND");
        }
        if (!selfId.equals(entity.getAddresseeId())) {
            throw AppException.forbidden("FORBIDDEN");
        }

        entity.setStatus(STATUS_ACCEPTED);
        entity.setUpdatedAt(OffsetDateTime.now());
        friendshipRepository.save(entity);

        PlayerAccountEntity self = accountRepository.findById(selfId)
                .orElseThrow(() -> AppException.unauthorized("AUTH_REQUIRED"));
        PlayerAccountEntity requester = accountRepository.findById(entity.getRequesterId())
                .orElseThrow(() -> AppException.notFound("PLAYER_NOT_FOUND"));

        pushToPlayer(requester.getId(), "FRIEND_ACCEPTED", toSummary(self, true));
        return toSummary(requester, true);
    }

    @Transactional
    public void declineOrCancelRequest(String selfId, Long friendshipId) {
        FriendshipEntity entity = friendshipRepository.findById(friendshipId)
                .orElseThrow(() -> AppException.notFound("REQUEST_NOT_FOUND"));
        if (!STATUS_PENDING.equals(entity.getStatus())) {
            throw AppException.notFound("REQUEST_NOT_FOUND");
        }
        if (!selfId.equals(entity.getAddresseeId()) && !selfId.equals(entity.getRequesterId())) {
            throw AppException.forbidden("FORBIDDEN");
        }
        friendshipRepository.delete(entity);
    }

    @Transactional
    public void removeFriend(String selfId, String targetPlayerId) {
        String pairKey = FriendshipEntity.canonicalPairKey(selfId, targetPlayerId);
        FriendshipEntity entity = friendshipRepository.findByPairKey(pairKey)
                .filter(f -> STATUS_ACCEPTED.equals(f.getStatus()))
                .orElseThrow(() -> AppException.notFound("FRIENDSHIP_NOT_FOUND"));
        friendshipRepository.delete(entity);
        presenceRegistry.clearInvitesBetween(selfId, targetPlayerId);
    }

    @Transactional
    public void blockPlayer(String selfId, String targetPlayerId) {
        if (targetPlayerId == null || targetPlayerId.isBlank()) {
            throw AppException.notFound("PLAYER_NOT_FOUND");
        }
        String targetId = targetPlayerId.trim();
        if (selfId.equals(targetId)) {
            throw AppException.badRequest("CANNOT_BLOCK_SELF");
        }
        if (!accountRepository.existsById(targetId)) {
            throw AppException.notFound("PLAYER_NOT_FOUND");
        }

        String pairKey = FriendshipEntity.canonicalPairKey(selfId, targetId);
        OffsetDateTime now = OffsetDateTime.now();
        FriendshipEntity entity = friendshipRepository.findByPairKey(pairKey).orElseGet(() -> {
            FriendshipEntity f = new FriendshipEntity();
            f.setPairKey(pairKey);
            f.setCreatedAt(now);
            return f;
        });
        entity.setRequesterId(selfId);
        entity.setAddresseeId(targetId);
        entity.setStatus(STATUS_BLOCKED);
        entity.setUpdatedAt(now);
        friendshipRepository.save(entity);
        presenceRegistry.clearInvitesBetween(selfId, targetId);
    }

    @Transactional
    public void unblockPlayer(String selfId, String targetPlayerId) {
        String pairKey = FriendshipEntity.canonicalPairKey(selfId, targetPlayerId);
        FriendshipEntity entity = friendshipRepository.findByPairKey(pairKey)
                .filter(f -> STATUS_BLOCKED.equals(f.getStatus()) && selfId.equals(f.getRequesterId()))
                .orElseThrow(() -> AppException.notFound("BLOCK_NOT_FOUND"));
        friendshipRepository.delete(entity);
    }

    @Transactional(readOnly = true)
    public PlayerPresenceRegistry.PendingRoomInvite inviteFriendToRoom(
            String selfId, String targetPlayerId, String roomId) {
        if (targetPlayerId == null || targetPlayerId.isBlank()) {
            throw AppException.forbidden("GUEST_NOT_ALLOWED");
        }
        if (roomId == null || roomId.isBlank()) {
            throw AppException.badRequest("ROOM_ID_REQUIRED");
        }
        String pairKey = FriendshipEntity.canonicalPairKey(selfId, targetPlayerId.trim());
        FriendshipEntity friendship = friendshipRepository.findByPairKey(pairKey)
                .filter(f -> STATUS_ACCEPTED.equals(f.getStatus()))
                .orElseThrow(() -> AppException.forbidden("NOT_FRIENDS"));

        Room room = roomService.requireRoom(roomId.trim());
        synchronized (room) {
            if (room.getGameState() != GameState.LOBBY) {
                throw AppException.conflict("ROOM_PLAYING");
            }
            if (room.getUsers().size() >= room.settingsOrDefault().maxPlayers()) {
                throw AppException.conflict("ROOM_FULL");
            }
        }

        PlayerAccountEntity self = accountRepository.findById(selfId)
                .orElseThrow(() -> AppException.unauthorized("AUTH_REQUIRED"));

        String recipientId = otherId(friendship, selfId);
        PlayerPresenceRegistry.PendingRoomInvite invite = presenceRegistry.createInvite(
                self.getId(),
                self.getDisplayName(),
                self.getAvatarUrl(),
                recipientId,
                room.getRoomId(),
                room.getRoomName()
        );
        pushToPlayer(recipientId, "ROOM_INVITE", invite);
        return invite;
    }

    public void dismissInvite(String selfId, String inviteId) {
        presenceRegistry.dismissInvite(selfId, inviteId);
    }

    private FriendSummaryDto toSummary(PlayerAccountEntity acc, boolean includeRoom) {
        PlayerPresenceRegistry.PlayerStatus status = presenceRegistry.getStatus(acc.getId());
        String roomId = includeRoom ? status.roomId() : null;
        String roomName = includeRoom ? status.roomName() : null;
        if (roomId != null && roomService.getRoom(roomId) == null) {
            roomId = null;
            roomName = null;
        }
        return new FriendSummaryDto(
                acc.getId(),
                acc.getUsername(),
                acc.getDisplayName(),
                acc.getAvatarUrl(),
                acc.getBio() == null ? "" : acc.getBio(),
                acc.getPlayerTag(),
                PlayerAuthService.isVipActive(acc),
                acc.isPremium(),
                status.online(),
                roomId,
                roomName
        );
    }

    private void pushToPlayer(String playerId, String type, Object payload) {
        if (messagingTemplate == null || playerId == null) return;
        messagingTemplate.convertAndSend(
                "/topic/player/" + playerId,
                new PlayerNotificationEvent(type, payload)
        );
    }

    private static String otherId(FriendshipEntity f, String selfId) {
        return selfId.equals(f.getRequesterId()) ? f.getAddresseeId() : f.getRequesterId();
    }
}
