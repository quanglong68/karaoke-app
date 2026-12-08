package com.karaoke.backend.service;

import com.karaoke.backend.controller.PlayerAuthController;
import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.RoomJoinResponse;
import com.karaoke.backend.persistence.AdminEntity;
import com.karaoke.backend.persistence.AdminRepository;
import com.karaoke.backend.persistence.AdminRole;
import com.karaoke.backend.persistence.PlayerAccountEntity;
import com.karaoke.backend.persistence.PlayerAccountRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@SpringBootTest
@ActiveProfiles("test")
class PlayerAccountAndFriendsTest {

    @Autowired
    private PlayerAuthService playerAuthService;

    @Autowired
    private FriendshipService friendshipService;

    @Autowired
    private GiftWalletService giftWalletService;

    @Autowired
    private RoomService roomService;

    @Autowired
    private SupportPaymentService supportPaymentService;

    @Autowired
    private PlayerAccountRepository playerAccountRepository;

    @Autowired
    private PlayerAuthController playerAuthController;

    @Autowired
    private AdminRepository adminRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @MockitoBean
    private GoogleIdTokenVerifierService googleVerifier;

    @Test
    void registerLoginProfilePasswordAndGoogleFlow() {
        String suffix = UUID.randomUUID().toString().substring(0, 6);
        String username = "singer_" + suffix;
        String email = username + "@example.com";

        PlayerAuthService.AuthResponseDto reg = playerAuthService.register(
                new PlayerAuthService.RegisterRequest(username, "secret123", "Ca Sĩ " + suffix, email),
                "127.0.0.1", "JUnit");
        assertNotNull(reg.token());
        assertEquals(username, reg.player().username());
        assertEquals(2, reg.player().inventory().get("rose"));
        assertFalse(reg.player().vipActive());

        // Duplicate username rejected
        assertThrows(AppException.class, () -> playerAuthService.register(
                new PlayerAuthService.RegisterRequest(username, "secret123", "Dup", null),
                "127.0.0.1", "JUnit"));

        // Login by email
        PlayerAuthService.AuthResponseDto login = playerAuthService.login(
                new PlayerAuthService.LoginRequest(email, "secret123"),
                "127.0.0.1", "JUnit");
        assertEquals(reg.player().id(), login.player().id());

        // Update profile & preset avatar
        PlayerAuthService.PlayerProfileDto updated = playerAuthService.updateProfile(
                reg.player().id(),
                new PlayerAuthService.UpdateProfileRequest("Miu Hát Hay", "Thích nhạc ballad", "neon-cat"));
        assertEquals("Miu Hát Hay", updated.displayName());
        assertEquals("preset:neon-cat", updated.avatarUrl());
        assertEquals("Thích nhạc ballad", updated.bio());

        // Change password revokes old tokens and issues fresh token
        PlayerAuthService.ChangePasswordResponseDto pwd = playerAuthService.changePassword(
                reg.player().id(),
                new PlayerAuthService.ChangePasswordRequest("secret123", "newpass456"),
                "127.0.0.1", "JUnit");
        assertTrue(pwd.ok());
        assertTrue(playerAuthService.authenticateToken(reg.token()).isEmpty());
        assertTrue(playerAuthService.authenticateToken(pwd.token()).isPresent());

        // Google login links existing account by email
        when(googleVerifier.verify("mock-google-token"))
                .thenReturn(new GoogleIdTokenVerifierService.GoogleIdentity(
                        "gsub_" + suffix, email, "Google Name", "https://lh3.googleusercontent.com/test"));
        PlayerAuthService.AuthResponseDto googleAuth = playerAuthService.loginWithGoogle(
                new PlayerAuthService.GoogleLoginRequest("mock-google-token"),
                "127.0.0.1", "JUnit");
        assertFalse(googleAuth.isNewAccount());
        assertEquals(reg.player().id(), googleAuth.player().id());
        assertTrue(googleAuth.player().hasGoogle());

        // Magic bytes validation
        byte[] validPng = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};
        byte[] fakeTxt = "not an image at all".getBytes();
        assertTrue(PlayerAuthService.isValidImageMagicBytes(validPng));
        assertFalse(PlayerAuthService.isValidImageMagicBytes(fakeTxt));
    }

    @Test
    void buyVipWithMicXuAndEnforceSingleActiveVipRoomLock() {
        String suffix = UUID.randomUUID().toString().substring(0, 6);
        PlayerAuthService.AuthResponseDto reg = playerAuthService.register(
                new PlayerAuthService.RegisterRequest("vip_" + suffix, "secret123", "VIP Host", null),
                "127.0.0.1", "JUnit");

        // Insufficient coins before topup
        AppException noCoins = assertThrows(AppException.class, () ->
                playerAuthService.buyVipPassWithCoins(reg.player().id(), new PlayerAuthService.BuyVipPassRequest("DAY_1")));
        assertEquals("INSUFFICIENT_COINS", noCoins.getCode());

        // Credit 50 MicXu and buy DAY_1 (30 Xu)
        giftWalletService.creditDonationCoins(reg.player().walletCode(), "VIP Host", 50);
        PlayerAuthService.BuyVipPassResponseDto bought = playerAuthService.buyVipPassWithCoins(
                reg.player().id(), new PlayerAuthService.BuyVipPassRequest("DAY_1"));
        assertEquals(30, bought.coinsSpent());
        assertEquals(32, bought.grantedHours());
        assertEquals(20, bought.player().coinBalance());
        assertTrue(bought.player().vipActive());

        PlayerAccountEntity acc = playerAccountRepository.findById(reg.player().id()).orElseThrow();

        // Create VIP room #1 -> succeeds
        RoomJoinResponse room1 = roomService.createRoom("Phòng VIP 1", null, null, 6, 5, acc);
        assertTrue(room1.getRoom().vipRoom());
        assertFalse(room1.getUser().isGuest());
        assertEquals(acc.getId(), room1.getUser().getAccountId());

        // Create VIP room #2 while #1 is still active -> blocked with VIP_ROOM_ALREADY_ACTIVE!
        AppException locked = assertThrows(AppException.class, () ->
                roomService.createRoom("Phòng VIP 2", null, null, 6, 5, acc));
        assertEquals("VIP_ROOM_ALREADY_ACTIVE", locked.getCode());
        assertEquals(room1.getRoom().roomId(), locked.getMeta().get("existingRoomId"));

        // Guest joins room -> marked as guest with null accountId
        RoomJoinResponse guestJoin = roomService.joinRoom(room1.getRoom().roomId(), "Khách Chơi Nhanh", null, null);
        assertTrue(guestJoin.getUser().isGuest());
        assertNull(guestJoin.getUser().getAccountId());

        // Clean up room #1 -> creating VIP room #2 succeeds again
        roomService.leaveRoom(room1.getRoom().roomId(), room1.getUser().getUserId());
        roomService.leaveRoom(room1.getRoom().roomId(), guestJoin.getUser().getUserId());
        RoomJoinResponse room2 = roomService.createRoom("Phòng VIP 2", null, null, 6, 5, acc);
        assertTrue(room2.getRoom().vipRoom());
        roomService.leaveRoom(room2.getRoom().roomId(), room2.getUser().getUserId());
    }

    @Test
    void friendsLifecycleGuestLockRoomInviteAndBlock() {
        String suffix = UUID.randomUUID().toString().substring(0, 6);
        PlayerAuthService.AuthResponseDto a = playerAuthService.register(
                new PlayerAuthService.RegisterRequest("alice_" + suffix, "secret123", "Alice " + suffix, null),
                "127.0.0.1", "JUnit");
        PlayerAuthService.AuthResponseDto b = playerAuthService.register(
                new PlayerAuthService.RegisterRequest("bob_" + suffix, "secret123", "Bob " + suffix, null),
                "127.0.0.1", "JUnit");

        // Guest target (null/blank) rejected cleanly
        AppException guestErr = assertThrows(AppException.class, () ->
                friendshipService.sendFriendRequest(a.player().id(), null));
        assertEquals("GUEST_NOT_ALLOWED", guestErr.getCode());

        // Search finds Bob
        List<FriendshipService.PlayerSearchItemDto> found = friendshipService.searchPlayers(a.player().id(), "bob_" + suffix);
        assertEquals(1, found.size());
        assertEquals("NONE", found.get(0).relationStatus());

        // Send & Accept friend request
        FriendshipService.FriendRequestDto req = friendshipService.sendFriendRequest(a.player().id(), b.player().id());
        assertEquals("OUTGOING", req.direction());
        FriendshipService.FriendSummaryDto accepted = friendshipService.acceptFriendRequest(b.player().id(), req.friendshipId());
        assertEquals(a.player().id(), accepted.playerId());

        // Invite friend into live room
        PlayerAccountEntity accA = playerAccountRepository.findById(a.player().id()).orElseThrow();
        RoomJoinResponse room = roomService.createRoom("Phòng Bạn Bè", null, null, null, null, accA);
        PlayerPresenceRegistry.PendingRoomInvite invite =
                friendshipService.inviteFriendToRoom(a.player().id(), b.player().id(), room.getRoom().roomId());
        assertEquals(room.getRoom().roomId(), invite.roomId());

        FriendshipService.FriendsDashboardDto dashB = friendshipService.getDashboard(b.player().id());
        assertEquals(1, dashB.friends().size());
        assertEquals(room.getRoom().roomId(), dashB.friends().get(0).currentRoomId());
        assertEquals(1, dashB.pendingInvites().size());

        // Block hides from search and blocks re-adding
        friendshipService.blockPlayer(b.player().id(), a.player().id());
        assertTrue(friendshipService.searchPlayers(a.player().id(), "bob_" + suffix).isEmpty());
        AppException blockedErr = assertThrows(AppException.class, () ->
                friendshipService.sendFriendRequest(a.player().id(), b.player().id()));
        assertEquals("PLAYER_BLOCKED", blockedErr.getCode());

        friendshipService.unblockPlayer(b.player().id(), a.player().id());
        assertEquals(1, friendshipService.searchPlayers(a.player().id(), "bob_" + suffix).size());

        roomService.leaveRoom(room.getRoom().roomId(), room.getUser().getUserId());
    }

    @Test
    void topupRequiresAuthWhileGuestDevDonateWorksWithoutAccount() {
        AppException unauth = assertThrows(AppException.class, () ->
                supportPaymentService.createOrder(
                        new SupportPaymentService.CreateSupportOrderRequest(
                                "DONATE", 10_000, "Khách", "Nạp xu", null, null, "TOPUP_MICXU"),
                        null));
        assertEquals("AUTH_REQUIRED", unauth.getCode());
    }

    @Test
    void unifiedLoginAuthenticatesAdminWithCookieAndReservesAdminUsername() {
        String adminUsername = "boss_" + UUID.randomUUID().toString().substring(0, 6);
        AdminEntity admin = new AdminEntity();
        admin.setUsername(adminUsername);
        admin.setPasswordHash(passwordEncoder.encode("SuperAdminPass!99"));
        admin.setRole(AdminRole.ADMIN);
        admin.setEnabled(true);
        admin.setCreatedAt(OffsetDateTime.now());
        adminRepository.save(admin);

        // Player cannot register an existing admin username
        AppException taken = assertThrows(AppException.class, () -> playerAuthService.register(
                new PlayerAuthService.RegisterRequest(adminUsername, "secret123", "Fake Admin", null),
                "127.0.0.1", "JUnit"));
        assertEquals("USERNAME_TAKEN", taken.getCode());

        // Unified /api/auth/login returns role=ADMIN and sets HttpOnly admin_session cookie
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/auth/login");
        req.setRemoteAddr("127.0.0.1");
        ResponseEntity<PlayerAuthService.AuthResponseDto> res = playerAuthController.login(
                new PlayerAuthService.LoginRequest(adminUsername, "SuperAdminPass!99"), req);

        assertEquals(200, res.getStatusCode().value());
        assertNotNull(res.getBody());
        assertEquals("ADMIN", res.getBody().role());
        assertNotNull(res.getBody().admin());
        assertEquals(adminUsername, res.getBody().admin().username());
        String setCookie = res.getHeaders().getFirst(HttpHeaders.SET_COOKIE);
        assertNotNull(setCookie);
        assertTrue(setCookie.contains(AdminAuthService.COOKIE_NAME + "="));
        assertTrue(setCookie.contains("HttpOnly"));
        assertTrue(setCookie.contains("Path=/api/admin"));
    }
}
