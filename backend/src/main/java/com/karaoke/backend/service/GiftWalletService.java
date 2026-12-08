package com.karaoke.backend.service;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.MessageType;
import com.karaoke.backend.model.Room;
import com.karaoke.backend.model.SocketMessage;
import com.karaoke.backend.model.User;
import com.karaoke.backend.persistence.GiftTransactionEntity;
import com.karaoke.backend.persistence.GiftTransactionRepository;
import com.karaoke.backend.persistence.UserWalletEntity;
import com.karaoke.backend.persistence.UserWalletRepository;
import com.karaoke.backend.persistence.WalletGiftInventoryEntity;
import com.karaoke.backend.persistence.WalletGiftInventoryRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.*;

@Service
public class GiftWalletService {

    private static final Logger log = LoggerFactory.getLogger(GiftWalletService.class);
    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final String WALLET_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int MAX_BUY_QUANTITY = 99;
    private static final int MAX_SEND_QUANTITY = 10;

    public record CatalogResponseDto(
            List<GiftCatalog.GiftItemDto> gifts,
            List<GiftCatalog.CheckinDayRewardDto> checkinSchedule,
            int coinsPerThousandVnd) {
    }

    public record WalletInitRequest(
            String walletCode,
            String displayName) {
    }

    public record WalletStateDto(
            String walletCode,
            String displayName,
            int coinBalance,
            int totalCoinsEarned,
            int totalGiftsSent,
            int checkinStreak,
            boolean checkedInToday,
            int nextCheckinDay,
            Map<String, Integer> inventory) {
    }

    public record CheckinRequest(
            String walletCode,
            String displayName) {
    }

    public record CheckinResponseDto(
            boolean alreadyCheckedIn,
            int streakDay,
            GiftCatalog.CheckinDayRewardDto reward,
            WalletStateDto wallet) {
    }

    public record BuyGiftRequest(
            String walletCode,
            String giftId,
            Integer quantity) {
    }

    public record BuyGiftResponseDto(
            String giftId,
            int quantityBought,
            int coinsSpent,
            WalletStateDto wallet) {
    }

    public record SendGiftRequest(
            String walletCode,
            String roomId,
            String senderUserId,
            String senderName,
            String targetUserId,
            String targetName,
            String giftId,
            Integer quantity) {
    }

    public record GiftBroadcastPayload(
            String giftId,
            String giftName,
            String emoji,
            String effect,
            String tier,
            int quantity,
            String senderUserId,
            String senderName,
            String targetUserId,
            String targetName,
            boolean usedFreeInventory,
            int coinsSpent,
            long sentAtEpochMillis) {
    }

    public record SendGiftResponseDto(
            GiftBroadcastPayload broadcast,
            WalletStateDto wallet) {
    }

    private final SecureRandom secureRandom = new SecureRandom();
    private final UserWalletRepository walletRepository;
    private final WalletGiftInventoryRepository inventoryRepository;
    private final GiftTransactionRepository transactionRepository;
    private final RoomService roomService;
    private final SimpMessagingTemplate messagingTemplate;

    public GiftWalletService(
            UserWalletRepository walletRepository,
            WalletGiftInventoryRepository inventoryRepository,
            GiftTransactionRepository transactionRepository,
            RoomService roomService,
            SimpMessagingTemplate messagingTemplate) {
        this.walletRepository = walletRepository;
        this.inventoryRepository = inventoryRepository;
        this.transactionRepository = transactionRepository;
        this.roomService = roomService;
        this.messagingTemplate = messagingTemplate;
    }

    public CatalogResponseDto getCatalog() {
        return new CatalogResponseDto(GiftCatalog.items(), GiftCatalog.checkinSchedule(), 10);
    }

    @Transactional
    public WalletStateDto initOrGetWallet(WalletInitRequest request) {
        String requestedCode = request != null && request.walletCode() != null
                ? request.walletCode().trim().toUpperCase(Locale.ROOT)
                : "";
        String displayName = sanitizeName(request != null ? request.displayName() : null, "Ca sĩ ẩn danh");

        if (!requestedCode.isEmpty()) {
            Optional<UserWalletEntity> existing = walletRepository.findByWalletCodeIgnoreCase(requestedCode);
            if (existing.isPresent()) {
                UserWalletEntity wallet = existing.get();
                if (request != null && request.displayName() != null && !request.displayName().isBlank()
                        && !displayName.equals(wallet.getDisplayName())) {
                    wallet.setDisplayName(displayName);
                    wallet.setUpdatedAt(OffsetDateTime.now());
                    walletRepository.save(wallet);
                }
                return toWalletDto(wallet);
            }
        }

        UserWalletEntity created = createFreshWallet(displayName, true);
        return toWalletDto(created);
    }

    @Transactional(readOnly = true)
    public WalletStateDto lookupWallet(String walletCode) {
        String clean = requireWalletCode(walletCode);
        UserWalletEntity wallet = walletRepository.findByWalletCodeIgnoreCase(clean)
                .orElseThrow(() -> AppException.notFound("WALLET_NOT_FOUND"));
        return toWalletDto(wallet);
    }

    @Transactional
    public UserWalletEntity createBoundWallet(String displayName) {
        return createFreshWallet(sanitizeName(displayName, "Ca sĩ ẩn danh"), true);
    }

    @Transactional
    public void syncDisplayName(String walletCode, String displayName) {
        if (walletCode == null || walletCode.isBlank()) return;
        String safe = sanitizeName(displayName, "Ca sĩ ẩn danh");
        walletRepository.findByWalletCodeIgnoreCase(walletCode.trim()).ifPresent(w -> {
            if (!safe.equals(w.getDisplayName())) {
                w.setDisplayName(safe);
                w.setUpdatedAt(OffsetDateTime.now());
                walletRepository.save(w);
            }
        });
    }

    @Transactional
    public WalletStateDto deductCoins(String walletCode, int coins) {
        if (coins <= 0) {
            return lookupWallet(walletCode);
        }
        String clean = requireWalletCode(walletCode);
        UserWalletEntity wallet = walletRepository.findByWalletCodeForUpdate(clean)
                .orElseThrow(() -> AppException.notFound("WALLET_NOT_FOUND"));
        if (wallet.getCoinBalance() < coins) {
            throw AppException.badRequest("INSUFFICIENT_COINS");
        }
        wallet.setCoinBalance(wallet.getCoinBalance() - coins);
        wallet.setUpdatedAt(OffsetDateTime.now());
        walletRepository.save(wallet);
        return toWalletDto(wallet);
    }

    @Transactional
    public String creditDonationCoins(String requestedWalletCode, String payerName, int coinsToCredit) {
        String safeName = sanitizeName(payerName, "Mạnh Thường Quân");
        String cleanCode = requestedWalletCode == null ? "" : requestedWalletCode.trim().toUpperCase(Locale.ROOT);
        UserWalletEntity wallet;
        if (!cleanCode.isEmpty()) {
            wallet = walletRepository.findByWalletCodeForUpdate(cleanCode)
                    .orElseGet(() -> createFreshWalletWithCode(cleanCode, safeName, true));
        } else {
            wallet = createFreshWallet(safeName, true);
        }

        if (coinsToCredit > 0) {
            wallet.setCoinBalance(wallet.getCoinBalance() + coinsToCredit);
            wallet.setTotalCoinsEarned(wallet.getTotalCoinsEarned() + coinsToCredit);
            wallet.setDisplayName(safeName);
            wallet.setUpdatedAt(OffsetDateTime.now());
            walletRepository.save(wallet);
            log.info("Credited {} MicXu to wallet {} ({})", coinsToCredit, wallet.getWalletCode(), safeName);
        }
        return wallet.getWalletCode();
    }

    @Transactional
    public CheckinResponseDto dailyCheckin(CheckinRequest request) {
        String code = requireWalletCode(request != null ? request.walletCode() : null);
        UserWalletEntity wallet = walletRepository.findByWalletCodeForUpdate(code)
                .orElseThrow(() -> AppException.notFound("WALLET_NOT_FOUND"));

        if (request != null && request.displayName() != null && !request.displayName().isBlank()) {
            wallet.setDisplayName(sanitizeName(request.displayName(), wallet.getDisplayName()));
        }

        LocalDate today = LocalDate.now(VN_ZONE);
        LocalDate last = wallet.getLastCheckinDate();
        if (today.equals(last)) {
            int currentDay = Math.max(1, Math.min(7, wallet.getCheckinStreak()));
            return new CheckinResponseDto(
                    true,
                    currentDay,
                    GiftCatalog.rewardForDay(currentDay),
                    toWalletDto(wallet)
            );
        }

        int nextDay;
        if (last != null && last.equals(today.minusDays(1))) {
            nextDay = (wallet.getCheckinStreak() % 7) + 1;
        } else {
            nextDay = 1;
        }

        GiftCatalog.CheckinDayRewardDto reward = GiftCatalog.rewardForDay(nextDay);
        wallet.setCheckinStreak(nextDay);
        wallet.setLastCheckinDate(today);
        wallet.setCoinBalance(wallet.getCoinBalance() + reward.bonusCoins());
        wallet.setTotalCoinsEarned(wallet.getTotalCoinsEarned() + reward.bonusCoins());
        wallet.setUpdatedAt(OffsetDateTime.now());
        walletRepository.save(wallet);

        addInventoryItem(wallet.getWalletCode(), reward.giftId(), reward.giftQuantity());
        log.info("Wallet {} daily check-in day {} -> +{} {} & +{} MicXu",
                wallet.getWalletCode(), nextDay, reward.giftQuantity(), reward.giftId(), reward.bonusCoins());

        return new CheckinResponseDto(false, nextDay, reward, toWalletDto(wallet));
    }

    @Transactional
    public BuyGiftResponseDto buyGift(BuyGiftRequest request) {
        String code = requireWalletCode(request != null ? request.walletCode() : null);
        GiftCatalog.GiftItemDto gift = GiftCatalog.findById(request != null ? request.giftId() : null)
                .orElseThrow(() -> AppException.badRequest("GIFT_NOT_FOUND"));
        int qty = request.quantity() != null ? request.quantity() : 1;
        if (qty < 1 || qty > MAX_BUY_QUANTITY) {
            throw AppException.badRequest("INVALID_GIFT_QUANTITY");
        }

        UserWalletEntity wallet = walletRepository.findByWalletCodeForUpdate(code)
                .orElseThrow(() -> AppException.notFound("WALLET_NOT_FOUND"));

        int totalCost = gift.coinPrice() * qty;
        if (wallet.getCoinBalance() < totalCost) {
            throw AppException.badRequest("INSUFFICIENT_COINS");
        }

        wallet.setCoinBalance(wallet.getCoinBalance() - totalCost);
        wallet.setUpdatedAt(OffsetDateTime.now());
        walletRepository.save(wallet);

        addInventoryItem(wallet.getWalletCode(), gift.id(), qty);
        return new BuyGiftResponseDto(gift.id(), qty, totalCost, toWalletDto(wallet));
    }

    @Transactional
    public SendGiftResponseDto sendGift(SendGiftRequest request) {
        String code = requireWalletCode(request != null ? request.walletCode() : null);
        GiftCatalog.GiftItemDto gift = GiftCatalog.findById(request != null ? request.giftId() : null)
                .orElseThrow(() -> AppException.badRequest("GIFT_NOT_FOUND"));
        int qty = request.quantity() != null ? request.quantity() : 1;
        if (qty < 1 || qty > MAX_SEND_QUANTITY) {
            throw AppException.badRequest("INVALID_GIFT_QUANTITY");
        }
        String roomId = request.roomId() == null ? "" : request.roomId().trim();
        if (roomId.isEmpty()) {
            throw AppException.badRequest("ROOM_ID_REQUIRED");
        }
        Room room = roomService.getRoom(roomId);
        if (room == null) {
            throw AppException.notFound("ROOM_NOT_FOUND");
        }

        UserWalletEntity wallet = walletRepository.findByWalletCodeForUpdate(code)
                .orElseThrow(() -> AppException.notFound("WALLET_NOT_FOUND"));

        // Consume free/owned inventory items first, then pay the remainder with MicXu coins.
        WalletGiftInventoryEntity inv = inventoryRepository
                .findByWalletCodeIgnoreCaseAndGiftId(wallet.getWalletCode(), gift.id())
                .orElse(null);
        int owned = inv != null ? Math.max(0, inv.getQuantity()) : 0;
        int useFromInventory = Math.min(owned, qty);
        int buyDirectly = qty - useFromInventory;
        int coinsNeeded = buyDirectly * gift.coinPrice();

        if (wallet.getCoinBalance() < coinsNeeded) {
            throw AppException.badRequest("INSUFFICIENT_COINS");
        }

        if (useFromInventory > 0 && inv != null) {
            inv.setQuantity(owned - useFromInventory);
            inv.setUpdatedAt(OffsetDateTime.now());
            inventoryRepository.save(inv);
        }
        if (coinsNeeded > 0) {
            wallet.setCoinBalance(wallet.getCoinBalance() - coinsNeeded);
        }

        String senderName = sanitizeName(request.senderName(), wallet.getDisplayName());
        String targetName = sanitizeName(request.targetName(), "Cả phòng");
        String senderUserId = request.senderUserId() != null ? request.senderUserId().trim() : "";
        String targetUserId = request.targetUserId() != null ? request.targetUserId().trim() : "";

        // Resolve canonical room user names when IDs exist in the live room.
        synchronized (room) {
            if (!senderUserId.isEmpty()) {
                User sender = room.getUserById(senderUserId);
                if (sender != null) {
                    senderName = sender.getUserName();
                }
            }
            if (!targetUserId.isEmpty() && !"ALL".equalsIgnoreCase(targetUserId)) {
                User target = room.getUserById(targetUserId);
                if (target != null) {
                    targetName = target.getUserName();
                }
            }
        }

        wallet.setTotalGiftsSent(wallet.getTotalGiftsSent() + qty);
        wallet.setDisplayName(senderName);
        wallet.setUpdatedAt(OffsetDateTime.now());
        walletRepository.save(wallet);

        GiftTransactionEntity tx = new GiftTransactionEntity();
        tx.setWalletCode(wallet.getWalletCode());
        tx.setRoomId(roomId);
        tx.setSenderName(senderName);
        tx.setTargetUserId(targetUserId.isEmpty() ? null : targetUserId);
        tx.setTargetName(targetName);
        tx.setGiftId(gift.id());
        tx.setQuantity(qty);
        tx.setCoinsSpent(coinsNeeded);
        tx.setCreatedAt(OffsetDateTime.now());
        transactionRepository.save(tx);

        GiftBroadcastPayload payload = new GiftBroadcastPayload(
                gift.id(),
                gift.name(),
                gift.emoji(),
                gift.effect(),
                gift.tier(),
                qty,
                senderUserId,
                senderName,
                targetUserId,
                targetName,
                useFromInventory > 0 && coinsNeeded == 0,
                coinsNeeded,
                System.currentTimeMillis()
        );

        broadcastGiftToRoom(roomId, payload);
        return new SendGiftResponseDto(payload, toWalletDto(wallet));
    }

    private void broadcastGiftToRoom(String roomId, GiftBroadcastPayload payload) {
        if (messagingTemplate == null) return;
        messagingTemplate.convertAndSend(
                "/topic/room/" + roomId,
                new SocketMessage(MessageType.GIFT, payload, payload.senderUserId(), payload.senderName(), roomId)
        );
        String qtyText = payload.quantity() > 1 ? (" x" + payload.quantity()) : "";
        String chatLine = String.format("🎁 %s vừa tặng %s %s%s cho %s!",
                payload.senderName(), payload.emoji(), payload.giftName(), qtyText, payload.targetName());
        messagingTemplate.convertAndSend(
                "/topic/room/" + roomId,
                new SocketMessage(MessageType.CHAT, chatLine, "gift-bot", "Quà Tặng", roomId)
        );
    }

    private UserWalletEntity createFreshWallet(String displayName, boolean grantWelcomeGift) {
        String code = generateUniqueWalletCode();
        return createFreshWalletWithCode(code, displayName, grantWelcomeGift);
    }

    private UserWalletEntity createFreshWalletWithCode(String code, String displayName, boolean grantWelcomeGift) {
        OffsetDateTime now = OffsetDateTime.now();
        UserWalletEntity wallet = new UserWalletEntity();
        wallet.setWalletCode(code);
        wallet.setDisplayName(displayName);
        wallet.setCoinBalance(0);
        wallet.setTotalCoinsEarned(0);
        wallet.setTotalGiftsSent(0);
        wallet.setCheckinStreak(0);
        wallet.setLastCheckinDate(null);
        wallet.setCreatedAt(now);
        wallet.setUpdatedAt(now);
        walletRepository.save(wallet);

        if (grantWelcomeGift) {
            // Gift every newcomer 2 free Roses so they can immediately try cheering in-room!
            addInventoryItem(code, "rose", 2);
        }
        return wallet;
    }

    private void addInventoryItem(String walletCode, String giftId, int delta) {
        if (delta <= 0) return;
        OffsetDateTime now = OffsetDateTime.now();
        WalletGiftInventoryEntity inv = inventoryRepository
                .findByWalletCodeIgnoreCaseAndGiftId(walletCode, giftId)
                .orElseGet(() -> {
                    WalletGiftInventoryEntity created = new WalletGiftInventoryEntity();
                    created.setWalletCode(walletCode);
                    created.setGiftId(giftId);
                    created.setQuantity(0);
                    return created;
                });
        inv.setQuantity(inv.getQuantity() + delta);
        inv.setUpdatedAt(now);
        inventoryRepository.save(inv);
    }

    private WalletStateDto toWalletDto(UserWalletEntity wallet) {
        LocalDate today = LocalDate.now(VN_ZONE);
        LocalDate last = wallet.getLastCheckinDate();
        boolean checkedInToday = today.equals(last);
        int nextDay;
        if (checkedInToday) {
            nextDay = (wallet.getCheckinStreak() % 7) + 1;
        } else if (last != null && last.equals(today.minusDays(1))) {
            nextDay = (wallet.getCheckinStreak() % 7) + 1;
        } else {
            nextDay = 1;
        }

        Map<String, Integer> inventory = new LinkedHashMap<>();
        for (GiftCatalog.GiftItemDto item : GiftCatalog.items()) {
            inventory.put(item.id(), 0);
        }
        for (WalletGiftInventoryEntity entry : inventoryRepository.findByWalletCodeIgnoreCase(wallet.getWalletCode())) {
            if (entry.getQuantity() > 0) {
                inventory.put(entry.getGiftId(), entry.getQuantity());
            }
        }

        return new WalletStateDto(
                wallet.getWalletCode(),
                wallet.getDisplayName(),
                wallet.getCoinBalance(),
                wallet.getTotalCoinsEarned(),
                wallet.getTotalGiftsSent(),
                wallet.getCheckinStreak(),
                checkedInToday,
                nextDay,
                inventory
        );
    }

    private String generateUniqueWalletCode() {
        for (int i = 0; i < 10; i++) {
            String candidate = randomCode(6);
            if (!walletRepository.existsById(candidate)) {
                return candidate;
            }
        }
        return UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase(Locale.ROOT);
    }

    private String randomCode(int len) {
        StringBuilder sb = new StringBuilder(len);
        for (int i = 0; i < len; i++) {
            sb.append(WALLET_ALPHABET.charAt(secureRandom.nextInt(WALLET_ALPHABET.length())));
        }
        return sb.toString();
    }

    private static String requireWalletCode(String raw) {
        if (raw == null || raw.isBlank()) {
            throw AppException.badRequest("WALLET_CODE_REQUIRED");
        }
        String clean = raw.trim().toUpperCase(Locale.ROOT);
        if (clean.length() < 4 || clean.length() > 12 || !clean.matches("[A-Z0-9]+")) {
            throw AppException.badRequest("WALLET_CODE_INVALID");
        }
        return clean;
    }

    private static String sanitizeName(String raw, String fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        String trimmed = raw.trim();
        if (trimmed.length() > 32) {
            trimmed = trimmed.substring(0, 32);
        }
        StringBuilder sb = new StringBuilder(trimmed.length());
        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);
            if (!Character.isISOControl(c)) sb.append(c);
        }
        String out = sb.toString().trim();
        return out.isEmpty() ? fallback : out;
    }
}
