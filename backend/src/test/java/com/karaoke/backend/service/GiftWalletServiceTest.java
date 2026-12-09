package com.karaoke.backend.service;

import com.karaoke.backend.config.SepayProperties;
import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.RoomJoinResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:giftwallet;DB_CLOSE_DELAY=-1",
        "app.allowed-origins=http://localhost:5173",
        "sepay.api-key=test_gift_sepay_key",
        "sepay.bank-id=MB",
        "sepay.account-number=0333333333",
        "sepay.account-name=NGUYEN VAN A"
})
class GiftWalletServiceTest {

    @Autowired
    private GiftWalletService giftWalletService;
    @Autowired
    private SupportPaymentService supportPaymentService;
    @Autowired
    private RoomService roomService;
    @Autowired
    private SepayProperties sepayProperties;

    @Test
    void fullWalletLifecycleCheckinDonateBuyAndSendGiftsInRoom() {
        var catalog = giftWalletService.getCatalog();
        assertEquals(8, catalog.gifts().size());
        assertEquals(7, catalog.checkinSchedule().size());

        // 1. Fresh wallet starts with 2 free welcome roses
        var wallet = giftWalletService.initOrGetWallet(new GiftWalletService.WalletInitRequest(null, "Ca Sĩ A"));
        assertNotNull(wallet.walletCode());
        assertEquals(6, wallet.walletCode().length());
        assertEquals(0, wallet.coinBalance());
        assertEquals(2, wallet.inventory().get("rose"));
        assertFalse(wallet.checkedInToday());

        // 2. Daily check-in Day 1 -> +3 roses (total 5) & +10 MicXu
        var checkin1 = giftWalletService.dailyCheckin(new GiftWalletService.CheckinRequest(wallet.walletCode(), "Ca Sĩ A"));
        assertFalse(checkin1.alreadyCheckedIn());
        assertEquals(1, checkin1.streakDay());
        assertEquals(10, checkin1.wallet().coinBalance());
        assertEquals(5, checkin1.wallet().inventory().get("rose"));
        assertTrue(checkin1.wallet().checkedInToday());

        // Repeat check-in same day must be idempotent
        var checkin2 = giftWalletService.dailyCheckin(new GiftWalletService.CheckinRequest(wallet.walletCode(), "Ca Sĩ A"));
        assertTrue(checkin2.alreadyCheckedIn());
        assertEquals(10, checkin2.wallet().coinBalance());
        assertEquals(5, checkin2.wallet().inventory().get("rose"));

        // 3. Cannot buy expensive gift without enough coins
        assertThrows(AppException.class, () -> giftWalletService.buyGift(
                new GiftWalletService.BuyGiftRequest(wallet.walletCode(), "super_stage", 1)));

        // 4. Top-up / Party Pass 50,000đ linked to wallet -> credits +600 MicXu (+20% PREMIUM bonus)
        var order = supportPaymentService.createOrder(new SupportPaymentService.CreateSupportOrderRequest(
                "PARTY_PASS", 50_000, "Ca Sĩ A", "Ủng hộ", null, wallet.walletCode()));
        assertEquals(600, order.grantedCoins());
        assertEquals(wallet.walletCode(), order.walletCode());

        var webhookRes = supportPaymentService.processSepayWebhook(
                "Apikey " + sepayProperties.getApiKey(),
                new SupportPaymentService.SepayWebhookPayload(
                        "MBBank", "2026-12-08", "0333333333", order.orderCode(), "in", 50_000L, "REF_GIFT_50K", null));
        assertEquals(Boolean.TRUE, webhookRes.get("success"));
        assertEquals(600, webhookRes.get("coinsGranted"));

        var reloaded = giftWalletService.lookupWallet(wallet.walletCode());
        assertEquals(610, reloaded.coinBalance());

        // 5. Buy 2x fireworks (60 * 2 = 120 Xu) -> balance 490, fireworks inventory = 2
        var bought = giftWalletService.buyGift(new GiftWalletService.BuyGiftRequest(wallet.walletCode(), "fireworks", 2));
        assertEquals(120, bought.coinsSpent());
        assertEquals(490, bought.wallet().coinBalance());
        assertEquals(2, bought.wallet().inventory().get("fireworks"));

        // 6. Send gifts in an active room
        RoomJoinResponse hostJoined = roomService.createRoom("Phòng Quà", "Ca Sĩ A");
        String roomId = hostJoined.getRoom().roomId();
        RoomJoinResponse singerJoined = roomService.joinRoom(roomId, "Ca Sĩ B");

        // 6a. Send 1 free rose -> consumes inventory (0 coins spent)
        var sentFree = giftWalletService.sendGift(new GiftWalletService.SendGiftRequest(
                wallet.walletCode(), roomId, hostJoined.getUser().getUserId(), "Ca Sĩ A",
                singerJoined.getUser().getUserId(), "Ca Sĩ B", "rose", 1));
        assertTrue(sentFree.broadcast().usedFreeInventory());
        assertEquals(0, sentFree.broadcast().coinsSpent());
        assertEquals(4, sentFree.wallet().inventory().get("rose"));
        assertEquals(490, sentFree.wallet().coinBalance());

        // 6b. Send 1 golden_crown directly with coins (150 Xu) -> balance 340
        var sentVip = giftWalletService.sendGift(new GiftWalletService.SendGiftRequest(
                wallet.walletCode(), roomId, hostJoined.getUser().getUserId(), "Ca Sĩ A",
                singerJoined.getUser().getUserId(), "Ca Sĩ B", "golden_crown", 1));
        assertFalse(sentVip.broadcast().usedFreeInventory());
        assertEquals(150, sentVip.broadcast().coinsSpent());
        assertEquals("PREMIUM", sentVip.broadcast().tier());
        assertEquals(340, sentVip.wallet().coinBalance());
        assertEquals(2, sentVip.wallet().totalGiftsSent());
    }
}
