package com.karaoke.backend.service;

import com.karaoke.backend.config.SepayProperties;
import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.GameSettings;
import com.karaoke.backend.model.Room;
import com.karaoke.backend.persistence.PaymentOrderEntity;
import com.karaoke.backend.persistence.PaymentOrderRepository;
import com.karaoke.backend.persistence.PlayerAccountEntity;
import com.karaoke.backend.persistence.PlayerAccountRepository;
import com.karaoke.backend.persistence.SupporterPassEntity;
import com.karaoke.backend.persistence.SupporterPassRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class SupportPaymentService {

    private static final Logger log = LoggerFactory.getLogger(SupportPaymentService.class);
    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final Pattern ORDER_CODE_PATTERN = Pattern.compile("(KRK(?:PASS|TIP|DON))[\\s_.-]*([0-9A-Z]{6})");
    private static final String PASS_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int ORDER_EXPIRY_MINUTES = 20;
    private static final int SLEEP_COMPENSATION_HOURS = 8;
    private static final int MIN_DONATE_VND = 3_000;
    private static final int MAX_DONATE_VND = 5_000_000;
    private static final int PREMIUM_THRESHOLD_VND = 50_000;

    public static boolean isRoomHostPass(String passType) {
        return "PARTY_PASS".equals(passType) || "PREMIUM".equals(passType);
    }

    public record SupporterHighlightDto(
            String ownerName,
            String passType,
            int amountVnd,
            String message,
            OffsetDateTime createdAt) {
    }

    public record TopSupporterDto(
            int rank,
            String ownerName,
            long totalAmountVnd,
            int donationCount,
            String message,
            String tier,
            boolean isPremium,
            OffsetDateTime latestAt) {
    }

    public record SupportSummaryDto(
            long monthlyRaisedVnd,
            int monthlyGoalVnd,
            int partyPassPriceVnd,
            int partyPassDurationHours,
            int partyPassMaxPlayers,
            List<SupporterHighlightDto> recentSupporters,
            List<TopSupporterDto> topSupporters,
            boolean sepayConfigured,
            String sleepCompensationNote) {
    }

    public record CreateSupportOrderRequest(
            String orderType, // DONATE | PARTY_PASS | TIP
            Integer amountVnd,
            String payerName,
            String message,
            String roomId,
            String walletCode,
            String purpose) { // DONATE_DEV | TOPUP_MICXU
        public CreateSupportOrderRequest(
                String orderType,
                Integer amountVnd,
                String payerName,
                String message,
                String roomId) {
            this(orderType, amountVnd, payerName, message, roomId, null, null);
        }

        public CreateSupportOrderRequest(
                String orderType,
                Integer amountVnd,
                String payerName,
                String message,
                String roomId,
                String walletCode) {
            this(orderType, amountVnd, payerName, message, roomId, walletCode, null);
        }
    }

    public record SupportOrderDto(
            String orderCode,
            String orderType,
            String purpose,
            int amountVnd,
            String payerName,
            String status,
            String qrUrl,
            String bankName,
            String accountNumber,
            String accountName,
            String passCode,
            String passType,
            int grantedDays,
            int grantedHours,
            int grantedCoins,
            String walletCode,
            boolean guestDonation,
            OffsetDateTime expiresAt,
            OffsetDateTime passExpiresAt) {
    }

    public record SupporterPassDto(
            boolean valid,
            String passCode,
            String passType,
            String ownerName,
            int maxPlayers,
            String walletCode,
            OffsetDateTime expiresAt) {
    }

    public record SepayWebhookPayload(
            String gateway,
            String transactionDate,
            String accountNumber,
            String content,
            String transferType,
            Long transferAmount,
            String referenceCode,
            String description) {
    }

    private final SecureRandom secureRandom = new SecureRandom();
    private final PaymentOrderRepository paymentOrderRepository;
    private final SupporterPassRepository supporterPassRepository;
    private final GameConfigService gameConfigService;
    private final SepayProperties sepayProperties;
    private final RoomService roomService;
    private final GiftWalletService giftWalletService;
    private final PlayerAccountRepository playerAccountRepository;

    public SupportPaymentService(
            PaymentOrderRepository paymentOrderRepository,
            SupporterPassRepository supporterPassRepository,
            GameConfigService gameConfigService,
            SepayProperties sepayProperties,
            RoomService roomService,
            GiftWalletService giftWalletService) {
        this(paymentOrderRepository, supporterPassRepository, gameConfigService,
                sepayProperties, roomService, giftWalletService, null);
    }

    @Autowired
    public SupportPaymentService(
            PaymentOrderRepository paymentOrderRepository,
            SupporterPassRepository supporterPassRepository,
            GameConfigService gameConfigService,
            SepayProperties sepayProperties,
            RoomService roomService,
            GiftWalletService giftWalletService,
            PlayerAccountRepository playerAccountRepository) {
        this.paymentOrderRepository = paymentOrderRepository;
        this.supporterPassRepository = supporterPassRepository;
        this.gameConfigService = gameConfigService;
        this.sepayProperties = sepayProperties;
        this.roomService = roomService;
        this.giftWalletService = giftWalletService;
        this.playerAccountRepository = playerAccountRepository;
    }

    @Transactional(readOnly = true)
    public SupportSummaryDto getSummary() {
        GameConfigService.PartyPassConfig cfg = gameConfigService.partyPassConfig();
        OffsetDateTime monthStart = OffsetDateTime.now(VN_ZONE)
                .withDayOfMonth(1).withHour(0).withMinute(0).withSecond(0).withNano(0);
        long realRaised = paymentOrderRepository.sumPaidAmountSince(monthStart);
        long baseline = monthlySocialProofBaselineVnd(monthStart);
        long raised = baseline + realRaised;

        List<SupporterPassEntity> realPasses = supporterPassRepository.findTop200ByOrderByCreatedAtDesc();

        List<SupporterHighlightDto> recent = new ArrayList<>(
                realPasses.stream()
                        .limit(8)
                        .map(p -> new SupporterHighlightDto(
                                p.getOwnerName(),
                                p.getPassType(),
                                p.getAmountVnd(),
                                p.getMessage(),
                                p.getCreatedAt()
                        ))
                        .toList()
        );
        if (recent.size() < 3) {
            List<SupporterHighlightDto> seedHighlights = List.of(
                    new SupporterHighlightDto("Minh Khôi", "PREMIUM", 50_000, "Quẩy hết đêm, giữ server thật mượt nhé!", monthStart.plusDays(1).plusHours(10)),
                    new SupporterHighlightDto("Hội Bách Khoa", "PARTY_PASS", 20_000, "Gồng server nha bro, phòng 8 người quá cháy!", monthStart.plusHours(14)),
                    new SupporterHighlightDto("Thảo Nhi", "PARTY_PASS", 10_000, "Cứu chủ quán tô mì trứng + xúc xích!", monthStart.plusHours(9))
            );
            for (SupporterHighlightDto seed : seedHighlights) {
                if (recent.size() >= 3) break;
                recent.add(seed);
            }
        }

        List<TopSupporterDto> topSupporters = buildTopSupporters(realPasses, monthStart);
        int pricePerDay = pricePerDayVnd(cfg);

        return new SupportSummaryDto(
                raised,
                cfg.tipGoalMonthlyVnd(),
                pricePerDay,
                cfg.durationHours(),
                cfg.maxPlayers(),
                recent,
                topSupporters,
                sepayProperties.isConfigured(),
                "Cứ " + String.format(Locale.US, "%,d", pricePerDay).replace(',', '.')
                        + "đ = 1 ngày Chủ Phòng VIP (" + cfg.maxPlayers()
                        + " người + tự chỉnh luật), tự động cộng bù +8h nghỉ đêm 01:00 – 07:00!"
        );
    }

    private static final class DonorAggregate {
        String displayName;
        long totalAmountVnd;
        int donationCount;
        String latestMessage;
        OffsetDateTime latestAt;
        boolean realDonor;

        DonorAggregate(String displayName, long totalAmountVnd, int donationCount,
                String latestMessage, OffsetDateTime latestAt, boolean realDonor) {
            this.displayName = displayName;
            this.totalAmountVnd = totalAmountVnd;
            this.donationCount = donationCount;
            this.latestMessage = latestMessage;
            this.latestAt = latestAt;
            this.realDonor = realDonor;
        }
    }

    private List<TopSupporterDto> buildTopSupporters(List<SupporterPassEntity> realPasses, OffsetDateTime monthStart) {
        Map<String, DonorAggregate> byKey = new LinkedHashMap<>();

        for (SupporterPassEntity pass : realPasses) {
            String name = pass.getOwnerName() == null ? "Ẩn danh hảo tâm" : pass.getOwnerName().trim();
            if (name.isEmpty()) {
                name = "Ẩn danh hảo tâm";
            }
            String key = name.toLowerCase(Locale.ROOT);
            DonorAggregate existing = byKey.get(key);
            if (existing == null) {
                byKey.put(key, new DonorAggregate(
                        name,
                        pass.getAmountVnd(),
                        1,
                        pass.getMessage(),
                        pass.getCreatedAt(),
                        true
                ));
            } else {
                existing.totalAmountVnd += pass.getAmountVnd();
                existing.donationCount += 1;
                if (existing.latestMessage == null && pass.getMessage() != null) {
                    existing.latestMessage = pass.getMessage();
                }
            }
        }

        // Seed social-proof top donors (with #1 50,000đ PREMIUM VIP); real donors with equal/higher totals automatically take #1.
        List<DonorAggregate> seeds = List.of(
                new DonorAggregate("Minh Khôi", 50_000L, 1, "Quẩy hết đêm, giữ server thật mượt nhé!", monthStart.plusDays(1).plusHours(10), false),
                new DonorAggregate("Hội Bách Khoa", 20_000L, 1, "Gồng server nha bro, phòng 8 người quá cháy!", monthStart.plusHours(14), false),
                new DonorAggregate("Thảo Nhi", 10_000L, 1, "Cứu chủ quán tô mì trứng + xúc xích!", monthStart.plusHours(9), false)
        );
        for (DonorAggregate seed : seeds) {
            String key = seed.displayName.toLowerCase(Locale.ROOT);
            byKey.putIfAbsent(key, seed);
        }

        List<DonorAggregate> sorted = new ArrayList<>(byKey.values());
        sorted.sort((a, b) -> {
            int cmpAmount = Long.compare(b.totalAmountVnd, a.totalAmountVnd);
            if (cmpAmount != 0) return cmpAmount;
            int cmpReal = Boolean.compare(b.realDonor, a.realDonor);
            if (cmpReal != 0) return cmpReal;
            if (a.latestAt != null && b.latestAt != null) {
                return b.latestAt.compareTo(a.latestAt);
            }
            return 0;
        });

        List<TopSupporterDto> result = new ArrayList<>();
        int limit = Math.min(sorted.size(), 5);
        for (int i = 0; i < limit; i++) {
            DonorAggregate agg = sorted.get(i);
            int rank = i + 1;
            boolean isPremium = rank == 1 || agg.totalAmountVnd >= PREMIUM_THRESHOLD_VND;
            String tier = rank == 1 ? "PREMIUM" : (rank == 2 ? "SILVER" : (rank == 3 ? "BRONZE" : "SUPPORTER"));
            result.add(new TopSupporterDto(
                    rank,
                    agg.displayName,
                    agg.totalAmountVnd,
                    agg.donationCount,
                    agg.latestMessage,
                    tier,
                    isPremium,
                    agg.latestAt
            ));
        }
        return result;
    }

    private static long monthlySocialProofBaselineVnd(OffsetDateTime monthStart) {
        long slot = Math.floorMod(monthStart.getYear() * 12L + monthStart.getMonthValue(), 4L);
        return 80_000L + slot * 3_000L; // Khớp tối thiểu Top 3 seed (50k + 20k + 10k = 80k)
    }

    public static int pricePerDayVnd(GameConfigService.PartyPassConfig cfg) {
        return Math.max(MIN_DONATE_VND, cfg != null ? cfg.priceVnd() : MIN_DONATE_VND);
    }

    public static int calculateGrantedHours(int amountVnd, GameConfigService.PartyPassConfig cfg) {
        int pricePerDay = pricePerDayVnd(cfg);
        long baseHours = Math.max(24L, ((long) amountVnd * 24L) / pricePerDay);
        return (int) Math.min(Integer.MAX_VALUE, baseHours + SLEEP_COMPENSATION_HOURS);
    }

    public static int calculateGrantedDays(int amountVnd, GameConfigService.PartyPassConfig cfg) {
        int pricePerDay = pricePerDayVnd(cfg);
        return (int) Math.max(1L, ((long) amountVnd) / pricePerDay);
    }

    @Transactional
    public SupportOrderDto createOrder(CreateSupportOrderRequest request) {
        return createOrder(request, null);
    }

    @Transactional
    public SupportOrderDto createOrder(CreateSupportOrderRequest request, PlayerAccountEntity account) {
        if (request == null) {
            throw AppException.badRequest("INVALID_ORDER_TYPE");
        }
        String type = request.orderType() == null || request.orderType().isBlank()
                ? "DONATE"
                : request.orderType().trim().toUpperCase(Locale.ROOT);
        if (!"PARTY_PASS".equals(type) && !"TIP".equals(type) && !"DONATE".equals(type)) {
            throw AppException.badRequest("INVALID_ORDER_TYPE");
        }

        String purpose = request.purpose() == null || request.purpose().isBlank()
                ? "DONATE_DEV"
                : request.purpose().trim().toUpperCase(Locale.ROOT);
        if (!"DONATE_DEV".equals(purpose) && !"TOPUP_MICXU".equals(purpose)) {
            throw AppException.badRequest("INVALID_ORDER_TYPE");
        }
        if ("TOPUP_MICXU".equals(purpose) && account == null) {
            throw AppException.unauthorized("AUTH_REQUIRED");
        }
        if (!sepayProperties.isConfigured()) {
            throw AppException.unavailable("SEPAY_NOT_CONFIGURED");
        }

        GameConfigService.PartyPassConfig cfg = gameConfigService.partyPassConfig();
        int pricePerDay = pricePerDayVnd(cfg);
        int amount;
        if (request.amountVnd() != null) {
            if (request.amountVnd() < MIN_DONATE_VND || request.amountVnd() > MAX_DONATE_VND) {
                throw AppException.badRequest("INVALID_TIP_AMOUNT");
            }
            amount = request.amountVnd();
        } else if ("PARTY_PASS".equals(type)) {
            amount = pricePerDay;
        } else {
            amount = 10_000;
        }

        String rawPayerName = (request.payerName() == null || request.payerName().trim().isEmpty())
                ? (account != null ? account.getDisplayName() : "Ẩn danh hảo tâm")
                : request.payerName();
        String payerName = sanitizeText(rawPayerName, 32, "USER_NAME_INVALID");
        String message = (request.message() != null && !request.message().isBlank())
                ? sanitizeOptional(request.message(), 140)
                : null;
        String roomId = (request.roomId() != null && !request.roomId().isBlank())
                ? sanitizeOptional(request.roomId(), 32)
                : null;
        String walletCode = account != null
                ? account.getWalletCode()
                : ((request.walletCode() != null && !request.walletCode().isBlank())
                        ? sanitizeOptional(request.walletCode().toUpperCase(Locale.ROOT), 12)
                        : null);
        boolean isGuestDevGift = account == null
                && "DONATE_DEV".equals(purpose)
                && "DONATE".equals(type)
                && walletCode == null;

        OffsetDateTime now = OffsetDateTime.now();
        String prefix = "PARTY_PASS".equals(type) ? "KRKPASS" : ("TIP".equals(type) ? "KRKTIP" : "KRKDON");
        String orderCode = generateUniqueOrderCode(prefix);

        PaymentOrderEntity order = new PaymentOrderEntity();
        order.setOrderCode(orderCode);
        order.setOrderType(type);
        order.setPurpose(purpose);
        order.setAccountId(account != null ? account.getId() : null);
        order.setAmountVnd(amount);
        order.setPayerName(payerName);
        order.setMessage(message);
        order.setRoomId(roomId);
        order.setWalletCode(walletCode);
        order.setCoinsGranted(isGuestDevGift ? 0 : GiftCatalog.calculateDonateCoins(amount));
        order.setStatus("PENDING");
        order.setCreatedAt(now);
        order.setExpiresAt(now.plusMinutes(ORDER_EXPIRY_MINUTES));
        paymentOrderRepository.save(order);

        return toOrderDto(order, null);
    }

    @Transactional(readOnly = true)
    public SupportOrderDto getOrderStatus(String orderCode) {
        if (orderCode == null || orderCode.isBlank()) {
            throw AppException.badRequest("ORDER_CODE_INVALID");
        }
        PaymentOrderEntity order = paymentOrderRepository.findByOrderCodeIgnoreCase(orderCode.trim())
                .orElseThrow(() -> AppException.notFound("ORDER_NOT_FOUND"));
        SupporterPassEntity pass = null;
        if (order.getPassCode() != null) {
            pass = supporterPassRepository.findById(order.getPassCode()).orElse(null);
        }
        return toOrderDto(order, pass);
    }

    @Transactional(readOnly = true)
    public SupporterPassDto verifyPass(String passCode) {
        if (passCode == null || passCode.isBlank()) {
            return new SupporterPassDto(false, "", "", "", 0, null, null);
        }
        GameConfigService.PartyPassConfig cfg = gameConfigService.partyPassConfig();
        return supporterPassRepository.findByPassCodeIgnoreCaseAndExpiresAtAfter(passCode.trim(), OffsetDateTime.now())
                .map(p -> new SupporterPassDto(
                        true,
                        p.getPassCode(),
                        p.getPassType(),
                        p.getOwnerName(),
                        isRoomHostPass(p.getPassType()) ? cfg.maxPlayers() : 0,
                        p.getWalletCode(),
                        p.getExpiresAt()
                ))
                .orElseGet(() -> new SupporterPassDto(false, passCode.trim().toUpperCase(Locale.ROOT), "", "", 0, null, null));
    }

    static Optional<String> extractOrderCode(String content, String description) {
        String rawContent = ((content != null ? content : "") + " "
                + (description != null ? description : "")).toUpperCase(Locale.ROOT);
        Matcher matcher = ORDER_CODE_PATTERN.matcher(rawContent);
        if (!matcher.find()) {
            return Optional.empty();
        }
        return Optional.of(matcher.group(1) + matcher.group(2));
    }

    @Transactional
    public Map<String, Object> processSepayWebhook(String authHeader, SepayWebhookPayload payload) {
        String configuredKey = sepayProperties.getApiKey() == null ? "" : sepayProperties.getApiKey().trim();
        if (configuredKey.isEmpty()) {
            throw AppException.unavailable("SEPAY_WEBHOOK_NOT_CONFIGURED");
        }
        String token = extractApikey(authHeader);
        if (token.isEmpty() || !MessageDigest.isEqual(
                configuredKey.getBytes(StandardCharsets.UTF_8),
                token.getBytes(StandardCharsets.UTF_8))) {
            log.warn("Rejected SePay webhook: invalid API key");
            throw AppException.unauthorized("INVALID_SEPAY_API_KEY");
        }

        log.info("Received SePay webhook: transferType={}, amount={}, content={}, ref={}",
                payload != null ? payload.transferType() : null,
                payload != null ? payload.transferAmount() : null,
                payload != null ? payload.content() : null,
                payload != null ? payload.referenceCode() : null);

        if (payload == null || !"in".equalsIgnoreCase(payload.transferType())) {
            return Map.of("success", false, "message", "Ignored non-incoming transaction");
        }

        Optional<String> extractedCode = extractOrderCode(payload.content(), payload.description());
        if (extractedCode.isEmpty()) {
            return Map.of("success", false, "message", "No Karaoke order code found");
        }
        String orderCode = extractedCode.get();

        Optional<PaymentOrderEntity> orderOpt = paymentOrderRepository.findByOrderCodeForUpdate(orderCode);
        if (orderOpt.isEmpty()) {
            log.warn("SePay webhook order not found: {}", orderCode);
            return Map.of("success", false, "message", "Order not found: " + orderCode);
        }

        PaymentOrderEntity order = orderOpt.get();
        if ("PAID".equalsIgnoreCase(order.getStatus())) {
            return Map.of("success", true, "message", "Already processed", "passCode", order.getPassCode() != null ? order.getPassCode() : "");
        }

        long transferAmount = payload.transferAmount() != null ? payload.transferAmount() : 0L;
        if (transferAmount < order.getAmountVnd()) {
            log.warn("SePay webhook insufficient amount for {}: got {} < required {}", orderCode, transferAmount, order.getAmountVnd());
            return Map.of("success", false, "message", "Insufficient transfer amount");
        }

        int effectiveAmount = (int) Math.min(MAX_DONATE_VND, Math.max(order.getAmountVnd(), transferAmount));
        OffsetDateTime now = OffsetDateTime.now();
        GameConfigService.PartyPassConfig cfg = gameConfigService.partyPassConfig();
        int grantedHours = calculateGrantedHours(effectiveAmount, cfg);
        int grantedDays = calculateGrantedDays(effectiveAmount, cfg);

        boolean hasAccount = order.getAccountId() != null && !order.getAccountId().isBlank();
        boolean isGuestDevGift = !hasAccount
                && "DONATE_DEV".equalsIgnoreCase(order.getPurpose())
                && "DONATE".equalsIgnoreCase(order.getOrderType())
                && (order.getWalletCode() == null || order.getWalletCode().isBlank());

        int grantedCoins = isGuestDevGift ? 0 : GiftCatalog.calculateDonateCoins(effectiveAmount);
        String creditedWalletCode = null;
        if (!isGuestDevGift) {
            creditedWalletCode = giftWalletService.creditDonationCoins(
                    order.getWalletCode(), order.getPayerName(), grantedCoins);
        }

        long currentTopAmount = currentHighestDonationVnd();
        long donorCumulative = effectiveAmount + existingDonorTotalVnd(order.getPayerName());
        boolean isPremium = effectiveAmount >= PREMIUM_THRESHOLD_VND || donorCumulative >= currentTopAmount;

        // Authenticated accounts earn MicXu directly (buy VIP Room Passes with MicXu!) & PREMIUM badge if >= 50k.
        // Guest "Bố thí cho Dev cute" grants gratitude leaderboard entry without issuing a shareable VIP room pass.
        // Legacy PARTY_PASS / TIP / unbound wallet orders keep issuing a pass code for full backwards compatibility.
        String passType;
        if (hasAccount) {
            passType = isPremium ? "PREMIUM" : "SUPPORTER";
            if (isPremium && playerAccountRepository != null) {
                playerAccountRepository.findByIdForUpdate(order.getAccountId()).ifPresent(acc -> {
                    acc.setPremium(true);
                    acc.setUpdatedAt(now);
                    playerAccountRepository.save(acc);
                });
            }
        } else if (isGuestDevGift) {
            passType = "SUPPORTER";
        } else {
            passType = isPremium ? "PREMIUM" : "PARTY_PASS";
        }

        OffsetDateTime passExpiresAt = now.plusHours(grantedHours);
        String passCode = generateUniquePassCode();
        SupporterPassEntity pass = new SupporterPassEntity();
        pass.setPassCode(passCode);
        pass.setPassType(passType);
        pass.setOwnerName(order.getPayerName());
        pass.setAmountVnd(effectiveAmount);
        pass.setMessage(order.getMessage());
        pass.setWalletCode(creditedWalletCode);
        pass.setAccountId(order.getAccountId());
        pass.setCreatedAt(now);
        pass.setExpiresAt(passExpiresAt);
        supporterPassRepository.save(pass);

        order.setAmountVnd(effectiveAmount);
        order.setWalletCode(creditedWalletCode);
        order.setCoinsGranted(grantedCoins);
        order.setStatus("PAID");
        order.setPaidAt(now);
        order.setPassCode((hasAccount || isGuestDevGift) ? null : passCode);
        order.setSepayRef(payload.referenceCode());
        paymentOrderRepository.save(order);

        if (order.getRoomId() != null && !isGuestDevGift && isRoomHostPass(passType)) {
            upgradeActiveRoomLive(order.getRoomId(), cfg.maxPlayers(), isPremium ? "PREMIUM" : "VIP_HOST");
        }

        log.info("Processed SePay support order {} (purpose={}, account={}, {} VND -> +{} MicXu)",
                order.getOrderCode(), order.getPurpose(),
                hasAccount ? order.getAccountId() : "guest", effectiveAmount, grantedCoins);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("success", true);
        result.put("passCode", order.getPassCode() != null ? order.getPassCode() : "");
        result.put("passType", passType);
        result.put("grantedDays", grantedDays);
        result.put("grantedHours", grantedHours);
        result.put("coinsGranted", grantedCoins);
        result.put("walletCode", creditedWalletCode != null ? creditedWalletCode : "");
        return result;
    }

    private long currentHighestDonationVnd() {
        long highest = PREMIUM_THRESHOLD_VND;
        Map<String, Long> totals = new HashMap<>();
        for (SupporterPassEntity p : supporterPassRepository.findTop200ByOrderByCreatedAtDesc()) {
            String key = (p.getOwnerName() == null ? "" : p.getOwnerName().trim().toLowerCase(Locale.ROOT));
            if (key.isEmpty()) continue;
            long next = totals.getOrDefault(key, 0L) + p.getAmountVnd();
            totals.put(key, next);
            if (next > highest) {
                highest = next;
            }
        }
        return highest;
    }

    private long existingDonorTotalVnd(String payerName) {
        if (payerName == null || payerName.isBlank()) return 0L;
        String target = payerName.trim().toLowerCase(Locale.ROOT);
        long sum = 0L;
        for (SupporterPassEntity p : supporterPassRepository.findTop200ByOrderByCreatedAtDesc()) {
            if (p.getOwnerName() != null && p.getOwnerName().trim().toLowerCase(Locale.ROOT).equals(target)) {
                sum += p.getAmountVnd();
            }
        }
        return sum;
    }

    private void upgradeActiveRoomLive(String roomId, int maxPlayers, String hostBadge) {
        Room room = roomService.getRoom(roomId);
        if (room == null) return;
        synchronized (room) {
            GameSettings current = room.settingsOrDefault();
            if (current.maxPlayers() < maxPlayers) {
                room.setSettings(new GameSettings(
                        current.maxRounds(),
                        maxPlayers,
                        current.buzzerSeconds(),
                        current.countdownSeconds(),
                        current.performanceSeconds(),
                        current.minPerformanceSeconds(),
                        current.evaluationSeconds(),
                        current.nextPhaseDelaySeconds(),
                        current.endGameDelaySeconds(),
                        current.successScore(),
                        current.lyricsWeight()
                ));
            }
            room.setVipRoom(true);
            if (!room.getUsers().isEmpty()) {
                room.getUsers().stream()
                        .filter(com.karaoke.backend.model.User::isHost)
                        .findFirst()
                        .ifPresent(host -> host.setBadge(hostBadge));
            }
            room.touch();
        }
    }

    private SupportOrderDto toOrderDto(PaymentOrderEntity order, SupporterPassEntity pass) {
        String effectiveStatus = ("PENDING".equalsIgnoreCase(order.getStatus())
                && order.getExpiresAt() != null
                && OffsetDateTime.now().isAfter(order.getExpiresAt()))
                ? "EXPIRED"
                : order.getStatus();
        String qrUrl = buildVietQrUrl(order.getAmountVnd(), order.getOrderCode());
        GameConfigService.PartyPassConfig cfg = gameConfigService.partyPassConfig();
        int grantedDays = calculateGrantedDays(order.getAmountVnd(), cfg);
        int grantedHours = calculateGrantedHours(order.getAmountVnd(), cfg);
        boolean isGuestDevGift = (order.getAccountId() == null || order.getAccountId().isBlank())
                && "DONATE_DEV".equalsIgnoreCase(order.getPurpose())
                && "DONATE".equalsIgnoreCase(order.getOrderType())
                && (order.getWalletCode() == null || order.getWalletCode().isBlank());
        int grantedCoins = isGuestDevGift
                ? 0
                : (order.getCoinsGranted() > 0
                        ? order.getCoinsGranted()
                        : GiftCatalog.calculateDonateCoins(order.getAmountVnd()));
        return new SupportOrderDto(
                order.getOrderCode(),
                order.getOrderType(),
                order.getPurpose() != null ? order.getPurpose() : "DONATE_DEV",
                order.getAmountVnd(),
                order.getPayerName(),
                effectiveStatus,
                qrUrl,
                sepayProperties.getBankName(),
                sepayProperties.getAccountNumber(),
                sepayProperties.getAccountName(),
                order.getPassCode(),
                pass != null ? pass.getPassType() : null,
                grantedDays,
                grantedHours,
                grantedCoins,
                order.getWalletCode(),
                isGuestDevGift,
                order.getExpiresAt(),
                pass != null ? pass.getExpiresAt() : null
        );
    }

    private String buildVietQrUrl(int amountVnd, String orderCode) {
        String bankId = urlEncode(sepayProperties.getBankId());
        String accNo = urlEncode(sepayProperties.getAccountNumber());
        String template = urlEncode(sepayProperties.getQrTemplate());
        String addInfo = urlEncode(orderCode);
        String accName = urlEncode(sepayProperties.getAccountName());
        return String.format(
                "https://img.vietqr.io/image/%s-%s-%s.png?amount=%d&addInfo=%s&accountName=%s",
                bankId, accNo, template, amountVnd, addInfo, accName
        );
    }

    private static String urlEncode(String raw) {
        return URLEncoder.encode(raw == null ? "" : raw.trim(), StandardCharsets.UTF_8).replace("+", "%20");
    }

    private static String extractApikey(String authHeader) {
        if (authHeader == null) return "";
        String trimmed = authHeader.trim();
        if (trimmed.regionMatches(true, 0, "Apikey ", 0, 7)) {
            return trimmed.substring(7).trim();
        }
        if (trimmed.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return trimmed.substring(7).trim();
        }
        return "";
    }

    private String generateUniqueOrderCode(String prefix) {
        for (int i = 0; i < 10; i++) {
            String candidate = prefix + randomCode(6);
            if (paymentOrderRepository.findByOrderCodeIgnoreCase(candidate).isEmpty()) {
                return candidate;
            }
        }
        return prefix + UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase(Locale.ROOT);
    }

    private String generateUniquePassCode() {
        for (int i = 0; i < 10; i++) {
            String candidate = randomCode(6);
            if (!supporterPassRepository.existsById(candidate)) {
                return candidate;
            }
        }
        return UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase(Locale.ROOT);
    }

    private String randomCode(int len) {
        StringBuilder sb = new StringBuilder(len);
        for (int i = 0; i < len; i++) {
            sb.append(PASS_ALPHABET.charAt(secureRandom.nextInt(PASS_ALPHABET.length())));
        }
        return sb.toString();
    }

    private static String sanitizeText(String raw, int maxLen, String errorCode) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > maxLen) {
            throw AppException.badRequest(errorCode);
        }
        for (int i = 0; i < trimmed.length(); i++) {
            if (Character.isISOControl(trimmed.charAt(i))) {
                throw AppException.badRequest(errorCode);
            }
        }
        return trimmed;
    }

    private static String sanitizeOptional(String raw, int maxLen) {
        String trimmed = raw.trim();
        if (trimmed.length() > maxLen) {
            trimmed = trimmed.substring(0, maxLen);
        }
        StringBuilder sb = new StringBuilder(trimmed.length());
        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);
            if (!Character.isISOControl(c)) sb.append(c);
        }
        return sb.toString();
    }
}
