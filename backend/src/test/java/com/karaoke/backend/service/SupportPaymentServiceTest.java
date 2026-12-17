package com.karaoke.backend.service;

import com.karaoke.backend.config.SepayProperties;
import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.RoomJoinResponse;
import com.karaoke.backend.persistence.PaymentOrderRepository;
import com.karaoke.backend.persistence.SupporterPassRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:supportpay;DB_CLOSE_DELAY=-1",
        "app.allowed-origins=http://localhost:5173",
        "sepay.api-key=test_karaoke_sepay_key",
        "sepay.bank-id=MB",
        "sepay.account-number=0333333333",
        "sepay.account-name=NGUYEN VAN A"
})
class SupportPaymentServiceTest {

    @Autowired
    private SupportPaymentService supportPaymentService;
    @Autowired
    private PaymentOrderRepository paymentOrderRepository;
    @Autowired
    private SupporterPassRepository supporterPassRepository;
    @Autowired
    private RoomService roomService;
    @Autowired
    private SepayProperties sepayProperties;

    @BeforeEach
    void resetDatabase() {
        supporterPassRepository.deleteAll();
        paymentOrderRepository.deleteAll();
    }

    @Test
    void partyPassWebhookIssues32HourPassAndUpgradesActiveRoom() {
        var zeroSummary = supportPaymentService.getSummary();
        assertEquals(0L, zeroSummary.monthlyRaisedVnd(),
                "Fresh database must start at 0đ with zero synthetic/fake donations");
        assertTrue(zeroSummary.recentSupporters().isEmpty(),
                "Fresh database must have no fake seeded highlights");
        assertTrue(zeroSummary.topSupporters().isEmpty(),
                "Fresh database must have no fake seeded donors");
        assertTrue(zeroSummary.sleepCompensationNote().contains("32h"),
                "Benefit note must mention total 32h pass validity");

        RoomJoinResponse hostJoined = roomService.createRoom("Phòng Đêm", "Long");
        String roomId = hostJoined.getRoom().roomId();

        var order = supportPaymentService.createOrder(new SupportPaymentService.CreateSupportOrderRequest(
                "PARTY_PASS", null, "Long", "Nuôi server", roomId));

        assertEquals(3000, order.amountVnd());
        assertEquals(1, order.grantedDays());
        assertEquals(32, order.grantedHours());
        assertTrue(order.orderCode().startsWith("KRKPASS"));
        assertTrue(order.qrUrl().contains("img.vietqr.io"));
        assertTrue(order.serverNowEpochMs() > 0L);
        assertTrue(order.remainingSeconds() > 0 && order.remainingSeconds() <= 1200,
                "VietQR remainingSeconds must be bounded <= 20:00 (1200s)");

        // Reject invalid key
        assertThrows(AppException.class, () -> supportPaymentService.processSepayWebhook(
                "Apikey wrong_key",
                new SupportPaymentService.SepayWebhookPayload(
                        "MBBank", "2026-12-04", "0333333333", order.orderCode(), "in", 3000L, "REF1", null)));

        // Process valid webhook with messy MBBank content (space + glued trailing text) and Bearer prefix
        String prefix = order.orderCode().substring(0, 7);
        String suffix = order.orderCode().substring(7);
        String messyContent = "MBVCB.123456." + prefix + " " + suffix + "CT TU NGUYEN VAN A";
        Map<String, Object> result = supportPaymentService.processSepayWebhook(
                "Bearer " + sepayProperties.getApiKey(),
                new SupportPaymentService.SepayWebhookPayload(
                        "MBBank", "2026-12-04", "0333333333", messyContent, "in", 3000L, "REF2", null));

        assertEquals(Boolean.TRUE, result.get("success"));
        String passCode = String.valueOf(result.get("passCode"));
        assertEquals(6, passCode.length());

        // Verify 32-hour duration (24h + 8h sleep compensation)
        var pass = supporterPassRepository.findById(passCode).orElseThrow();
        long hours = Duration.between(pass.getCreatedAt(), pass.getExpiresAt()).toHours();
        assertEquals(32, hours);

        // Verify active room upgraded live to 8 players + VIP host badge
        var upgradedRoom = roomService.getRoom(roomId);
        assertTrue(upgradedRoom.isVipRoom());
        assertEquals(8, upgradedRoom.settingsOrDefault().maxPlayers());
        assertEquals("VIP_HOST", upgradedRoom.getUsers().get(0).getBadge());

        // Idempotent repeat webhook does not double-issue
        Map<String, Object> repeat = supportPaymentService.processSepayWebhook(
                "Apikey " + sepayProperties.getApiKey(),
                new SupportPaymentService.SepayWebhookPayload(
                        "MBBank", "2026-12-04", "0333333333", order.orderCode(), "in", 3000L, "REF2", null));
        assertEquals(Boolean.TRUE, repeat.get("success"));
        assertEquals(passCode, repeat.get("passCode"));
    }

    @Test
    void customDonateRejectsUnder3000ScalesRoomHostDaysAndCrownsTop1Premium() {
        assertThrows(AppException.class, () -> supportPaymentService.createOrder(
                new SupportPaymentService.CreateSupportOrderRequest("DONATE", 2000, "Bạn A", "Ủng hộ", null)));
        assertThrows(AppException.class, () -> supportPaymentService.createOrder(
                new SupportPaymentService.CreateSupportOrderRequest("TIP", 500, "Bạn A", "Ủng hộ", null)));

        // Guest server support donation (15,000đ, no account): gratitude record only, no shareable VIP room code
        var midOrder = supportPaymentService.createOrder(
                new SupportPaymentService.CreateSupportOrderRequest("DONATE", 15_000, "Bạn Mì Tôm", "Cứu đói", null));
        assertTrue(midOrder.orderCode().startsWith("KRKDON"));
        assertTrue(midOrder.guestDonation());
        assertEquals(0, midOrder.grantedCoins());

        var midRes = supportPaymentService.processSepayWebhook(
                "Apikey " + sepayProperties.getApiKey(),
                new SupportPaymentService.SepayWebhookPayload(
                        "MBBank", "2026-12-04", "0333333333", midOrder.orderCode(), "in", 15_000L, "REF_MID", null));
        assertEquals("SUPPORTER", midRes.get("passType"));
        assertEquals("", midRes.get("passCode"));

        // Legacy PARTY_PASS 60,000đ -> 20 days (480h + 8h = 488h), PREMIUM passType & overtakes #1 on Top Supporters!
        var vipOrder = supportPaymentService.createOrder(
                new SupportPaymentService.CreateSupportOrderRequest("PARTY_PASS", 60_000, "Đại Gia Karaoke", "Quẩy banh nóc!", null));
        assertEquals(20, vipOrder.grantedDays());
        assertEquals(488, vipOrder.grantedHours());

        var vipRes = supportPaymentService.processSepayWebhook(
                "Apikey " + sepayProperties.getApiKey(),
                new SupportPaymentService.SepayWebhookPayload(
                        "MBBank", "2026-12-04", "0333333333", vipOrder.orderCode(), "in", 60_000L, "REF_VIP", null));
        assertEquals("PREMIUM", vipRes.get("passType"));
        String vipCode = String.valueOf(vipRes.get("passCode"));
        var vipVerify = supportPaymentService.verifyPass(vipCode);
        assertTrue(vipVerify.valid());
        assertEquals(8, vipVerify.maxPlayers());
        assertTrue(vipVerify.expiresAt().isAfter(OffsetDateTime.now().plusDays(19)));

        // Creating a room with PREMIUM pass grants 8-player VIP room + PREMIUM badge
        RoomJoinResponse premiumRoom = roomService.createRoom("Phòng Đại Gia", "Đại Gia Karaoke", vipCode, 7, 6);
        assertTrue(premiumRoom.getRoom().vipRoom());
        assertEquals(8, premiumRoom.getRoom().maxPlayers());
        assertEquals("PREMIUM", premiumRoom.getUser().getBadge());

        var summary = supportPaymentService.getSummary();
        assertEquals(8, summary.partyPassMaxPlayers());
        assertEquals(75_000L, summary.monthlyRaisedVnd(),
                "Monthly raised total must match exact sum of real paid orders (15k + 60k = 75k)");
        assertEquals(2, summary.recentSupporters().size());
        assertEquals(2, summary.topSupporters().size());
        assertEquals("Đại Gia Karaoke", summary.topSupporters().get(0).ownerName());
        assertEquals(60_000L, summary.topSupporters().get(0).totalAmountVnd());
        assertTrue(summary.topSupporters().get(0).isPremium());
        assertEquals("PREMIUM", summary.topSupporters().get(0).tier());
        assertEquals("Bạn Mì Tôm", summary.topSupporters().get(1).ownerName());
        assertEquals(15_000L, summary.topSupporters().get(1).totalAmountVnd());
    }
}
