package com.karaoke.backend.service;

import com.karaoke.backend.config.SepayProperties;
import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.RoomJoinResponse;
import com.karaoke.backend.persistence.PaymentOrderRepository;
import com.karaoke.backend.persistence.SupporterPassRepository;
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

    @Test
    void partyPassWebhookIssues32HourPassAndUpgradesActiveRoom() {
        var zeroSummary = supportPaymentService.getSummary();
        assertTrue(zeroSummary.monthlyRaisedVnd() >= 36_000L && zeroSummary.monthlyRaisedVnd() < 50_000L,
                "Social proof baseline must be > 0 and < 50k");
        assertTrue(zeroSummary.sleepCompensationNote().contains("01:00 – 07:00"),
                "Sleep compensation note must match frontend 01:00 – 07:00 schedule");

        RoomJoinResponse hostJoined = roomService.createRoom("Phòng Đêm", "Long");
        String roomId = hostJoined.getRoom().roomId();

        var order = supportPaymentService.createOrder(new SupportPaymentService.CreateSupportOrderRequest(
                "PARTY_PASS", null, "Long", "Nuôi server", roomId));

        assertEquals(3000, order.amountVnd());
        assertTrue(order.orderCode().startsWith("KRKPASS"));
        assertTrue(order.qrUrl().contains("img.vietqr.io"));

        // Reject invalid key
        assertThrows(AppException.class, () -> supportPaymentService.processSepayWebhook(
                "Apikey wrong_key",
                new SupportPaymentService.SepayWebhookPayload(
                        "MBBank", "2026-12-04", "0333333333", order.orderCode(), "in", 3000L, "REF1", null)));

        // Process valid webhook
        Map<String, Object> result = supportPaymentService.processSepayWebhook(
                "Apikey " + sepayProperties.getApiKey(),
                new SupportPaymentService.SepayWebhookPayload(
                        "MBBank", "2026-12-04", "0333333333", "CK " + order.orderCode(), "in", 3000L, "REF2", null));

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
    void tipOrderRejectsAmountUnder2000AndGrants30DayCrownWhenPaid() {
        assertThrows(AppException.class, () -> supportPaymentService.createOrder(
                new SupportPaymentService.CreateSupportOrderRequest("TIP", 500, "Bạn A", "Ủng hộ", null)));

        var tipOrder = supportPaymentService.createOrder(
                new SupportPaymentService.CreateSupportOrderRequest("TIP", 10000, "Bạn Mì Tôm", "Cứu đói", null));
        assertTrue(tipOrder.orderCode().startsWith("KRKTIP"));

        var res = supportPaymentService.processSepayWebhook(
                "Apikey " + sepayProperties.getApiKey(),
                new SupportPaymentService.SepayWebhookPayload(
                        "MBBank", "2026-12-04", "0333333333", tipOrder.orderCode(), "in", 10000L, "REF_TIP", null));
        assertEquals("SUPPORTER_CROWN", res.get("passType"));
        var verify = supportPaymentService.verifyPass(String.valueOf(res.get("passCode")));
        assertTrue(verify.valid());
        assertTrue(verify.expiresAt().isAfter(OffsetDateTime.now().plusDays(29)));

        var summary = supportPaymentService.getSummary();
        assertTrue(summary.monthlyRaisedVnd() >= 46_000L && summary.monthlyRaisedVnd() < 65_000L,
                "Social proof baseline + paid order must increase total cleanly");
        assertEquals(8, summary.partyPassMaxPlayers());
        assertTrue(summary.recentSupporters().size() >= 3);
    }
}
