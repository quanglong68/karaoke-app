package com.karaoke.backend.service;

import com.karaoke.backend.config.SepayProperties;
import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.model.GameSettings;
import com.karaoke.backend.model.Room;
import com.karaoke.backend.persistence.PaymentOrderEntity;
import com.karaoke.backend.persistence.PaymentOrderRepository;
import com.karaoke.backend.persistence.SupporterPassEntity;
import com.karaoke.backend.persistence.SupporterPassRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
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
    private static final Pattern ORDER_CODE_PATTERN = Pattern.compile("(KRK(?:PASS|TIP)[0-9A-Z]+)");
    private static final String PASS_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int ORDER_EXPIRY_MINUTES = 20;
    private static final int SUPPORTER_CROWN_DAYS = 30;
    private static final int MIN_TIP_VND = 2_000;
    private static final int MAX_TIP_VND = 5_000_000;

    public record SupporterHighlightDto(
            String ownerName,
            String passType,
            int amountVnd,
            String message,
            OffsetDateTime createdAt) {
    }

    public record SupportSummaryDto(
            long monthlyRaisedVnd,
            int monthlyGoalVnd,
            int partyPassPriceVnd,
            int partyPassDurationHours,
            int partyPassMaxPlayers,
            List<SupporterHighlightDto> recentSupporters,
            boolean sepayConfigured,
            String sleepCompensationNote) {
    }

    public record CreateSupportOrderRequest(
            String orderType, // PARTY_PASS | TIP
            Integer amountVnd,
            String payerName,
            String message,
            String roomId) {
    }

    public record SupportOrderDto(
            String orderCode,
            String orderType,
            int amountVnd,
            String payerName,
            String status,
            String qrUrl,
            String bankName,
            String accountNumber,
            String accountName,
            String passCode,
            String passType,
            OffsetDateTime expiresAt,
            OffsetDateTime passExpiresAt) {
    }

    public record SupporterPassDto(
            boolean valid,
            String passCode,
            String passType,
            String ownerName,
            int maxPlayers,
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

    public SupportPaymentService(
            PaymentOrderRepository paymentOrderRepository,
            SupporterPassRepository supporterPassRepository,
            GameConfigService gameConfigService,
            SepayProperties sepayProperties,
            RoomService roomService) {
        this.paymentOrderRepository = paymentOrderRepository;
        this.supporterPassRepository = supporterPassRepository;
        this.gameConfigService = gameConfigService;
        this.sepayProperties = sepayProperties;
        this.roomService = roomService;
    }

    @Transactional(readOnly = true)
    public SupportSummaryDto getSummary() {
        GameConfigService.PartyPassConfig cfg = gameConfigService.partyPassConfig();
        OffsetDateTime monthStart = OffsetDateTime.now(VN_ZONE)
                .withDayOfMonth(1).withHour(0).withMinute(0).withSecond(0).withNano(0);
        long realRaised = paymentOrderRepository.sumPaidAmountSince(monthStart);
        long baseline = monthlySocialProofBaselineVnd(monthStart);
        long raised = baseline + realRaised;

        List<SupporterHighlightDto> recent = new ArrayList<>(
                supporterPassRepository.findByOrderByCreatedAtDesc(PageRequest.of(0, 8))
                        .stream()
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
                    new SupporterHighlightDto("Minh KTX", "PARTY_PASS", 3_000, "Cứu chủ quán tô mì!", monthStart.plusHours(9)),
                    new SupporterHighlightDto("Hội Bách Khoa", "SUPPORTER_CROWN", 10_000, "Gồng server nha bro", monthStart.plusHours(14)),
                    new SupporterHighlightDto("Thảo Nhi", "PARTY_PASS", 3_000, "Mở phòng 8 bạn quẩy!", monthStart.plusDays(1).plusHours(2))
            );
            for (SupporterHighlightDto seed : seedHighlights) {
                if (recent.size() >= 3) break;
                recent.add(seed);
            }
        }

        return new SupportSummaryDto(
                raised,
                cfg.tipGoalMonthlyVnd(),
                cfg.priceVnd(),
                cfg.durationHours(),
                cfg.maxPlayers(),
                recent,
                sepayProperties.isConfigured(),
                "Server nghỉ đêm 01:00 – 07:00 cho đỡ tốn điện nên Vé Chủ Phòng tự động cộng bù sẵn +8h thành "
                        + cfg.durationHours() + " tiếng!"
        );
    }

    private static long monthlySocialProofBaselineVnd(OffsetDateTime monthStart) {
        long slot = Math.floorMod(monthStart.getYear() * 12L + monthStart.getMonthValue(), 4L);
        return 36_000L + slot * 3_000L; // 36.000đ..45.000đ (< 50.000đ) để bar luôn sống động > 0đ
    }

    @Transactional
    public SupportOrderDto createOrder(CreateSupportOrderRequest request) {
        if (!sepayProperties.isConfigured()) {
            throw AppException.unavailable("SEPAY_NOT_CONFIGURED");
        }
        if (request == null || request.orderType() == null) {
            throw AppException.badRequest("INVALID_ORDER_TYPE");
        }
        String type = request.orderType().trim().toUpperCase(Locale.ROOT);
        if (!"PARTY_PASS".equals(type) && !"TIP".equals(type)) {
            throw AppException.badRequest("INVALID_ORDER_TYPE");
        }

        GameConfigService.PartyPassConfig cfg = gameConfigService.partyPassConfig();
        int amount;
        if ("PARTY_PASS".equals(type)) {
            amount = cfg.priceVnd();
        } else {
            int requestedAmount = request.amountVnd() != null ? request.amountVnd() : 10_000;
            if (requestedAmount < MIN_TIP_VND || requestedAmount > MAX_TIP_VND) {
                throw AppException.badRequest("INVALID_TIP_AMOUNT");
            }
            amount = requestedAmount;
        }

        String payerName = (request.payerName() == null || request.payerName().trim().isEmpty())
                ? "Ẩn danh hảo tâm"
                : sanitizeText(request.payerName(), 32, "USER_NAME_INVALID");
        String message = (request.message() != null && !request.message().isBlank())
                ? sanitizeOptional(request.message(), 140)
                : null;
        String roomId = (request.roomId() != null && !request.roomId().isBlank())
                ? sanitizeOptional(request.roomId(), 32)
                : null;

        OffsetDateTime now = OffsetDateTime.now();
        String prefix = "PARTY_PASS".equals(type) ? "KRKPASS" : "KRKTIP";
        String orderCode = generateUniqueOrderCode(prefix);

        PaymentOrderEntity order = new PaymentOrderEntity();
        order.setOrderCode(orderCode);
        order.setOrderType(type);
        order.setAmountVnd(amount);
        order.setPayerName(payerName);
        order.setMessage(message);
        order.setRoomId(roomId);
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
            return new SupporterPassDto(false, "", "", "", 0, null);
        }
        GameConfigService.PartyPassConfig cfg = gameConfigService.partyPassConfig();
        return supporterPassRepository.findByPassCodeIgnoreCaseAndExpiresAtAfter(passCode.trim(), OffsetDateTime.now())
                .map(p -> new SupporterPassDto(
                        true,
                        p.getPassCode(),
                        p.getPassType(),
                        p.getOwnerName(),
                        "PARTY_PASS".equals(p.getPassType()) ? cfg.maxPlayers() : 0,
                        p.getExpiresAt()
                ))
                .orElseGet(() -> new SupporterPassDto(false, passCode.trim().toUpperCase(Locale.ROOT), "", "", 0, null));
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
            throw AppException.unauthorized("INVALID_SEPAY_API_KEY");
        }

        if (payload == null || !"in".equalsIgnoreCase(payload.transferType())) {
            return Map.of("success", false, "message", "Ignored non-incoming transaction");
        }

        String rawContent = ((payload.content() != null ? payload.content() : "") + " "
                + (payload.description() != null ? payload.description() : "")).toUpperCase(Locale.ROOT);
        Matcher matcher = ORDER_CODE_PATTERN.matcher(rawContent);
        if (!matcher.find()) {
            return Map.of("success", false, "message", "No Karaoke order code found");
        }
        String orderCode = matcher.group(1);

        Optional<PaymentOrderEntity> orderOpt = paymentOrderRepository.findByOrderCodeForUpdate(orderCode);
        if (orderOpt.isEmpty()) {
            return Map.of("success", false, "message", "Order not found: " + orderCode);
        }

        PaymentOrderEntity order = orderOpt.get();
        if ("PAID".equalsIgnoreCase(order.getStatus())) {
            return Map.of("success", true, "message", "Already processed", "passCode", order.getPassCode() != null ? order.getPassCode() : "");
        }

        long transferAmount = payload.transferAmount() != null ? payload.transferAmount() : 0L;
        if (transferAmount < order.getAmountVnd()) {
            return Map.of("success", false, "message", "Insufficient transfer amount");
        }

        OffsetDateTime now = OffsetDateTime.now();
        GameConfigService.PartyPassConfig cfg = gameConfigService.partyPassConfig();
        String passType = "PARTY_PASS".equals(order.getOrderType()) ? "PARTY_PASS" : "SUPPORTER_CROWN";
        OffsetDateTime passExpiresAt = "PARTY_PASS".equals(passType)
                ? now.plusHours(cfg.durationHours())
                : now.plusDays(SUPPORTER_CROWN_DAYS);

        String passCode = generateUniquePassCode();
        SupporterPassEntity pass = new SupporterPassEntity();
        pass.setPassCode(passCode);
        pass.setPassType(passType);
        pass.setOwnerName(order.getPayerName());
        pass.setAmountVnd(order.getAmountVnd());
        pass.setMessage(order.getMessage());
        pass.setCreatedAt(now);
        pass.setExpiresAt(passExpiresAt);
        supporterPassRepository.save(pass);

        order.setStatus("PAID");
        order.setPaidAt(now);
        order.setPassCode(passCode);
        order.setSepayRef(payload.referenceCode());
        paymentOrderRepository.save(order);

        if ("PARTY_PASS".equals(passType) && order.getRoomId() != null) {
            upgradeActiveRoomLive(order.getRoomId(), cfg.maxPlayers());
        }

        log.info("Processed SePay support order {} ({}) -> pass {}", order.getOrderCode(), passType, passCode);
        return Map.of("success", true, "passCode", passCode, "passType", passType);
    }

    private void upgradeActiveRoomLive(String roomId, int maxPlayers) {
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
                        .ifPresent(host -> host.setBadge("VIP_HOST"));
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
        return new SupportOrderDto(
                order.getOrderCode(),
                order.getOrderType(),
                order.getAmountVnd(),
                order.getPayerName(),
                effectiveStatus,
                qrUrl,
                sepayProperties.getBankName(),
                sepayProperties.getAccountNumber(),
                sepayProperties.getAccountName(),
                order.getPassCode(),
                pass != null ? pass.getPassType() : null,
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
