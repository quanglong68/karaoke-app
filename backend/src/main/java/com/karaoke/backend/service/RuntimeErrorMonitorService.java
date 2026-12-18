package com.karaoke.backend.service;

import com.karaoke.backend.exception.AppException;
import com.karaoke.backend.persistence.RuntimeErrorLogEntity;
import com.karaoke.backend.persistence.RuntimeErrorLogRepository;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;

@Service
public class RuntimeErrorMonitorService {

    private static final Logger log = LoggerFactory.getLogger(RuntimeErrorMonitorService.class);

    private static final Set<String> ALLOWED_CLIENT_SOURCES = Set.of(
            "FRONTEND_JS", "FRONTEND_PROMISE", "FRONTEND_BOUNDARY", "FRONTEND_API_5XX"
    );
    private static final Set<String> ALLOWED_STATUSES = Set.of("OPEN", "RESOLVED", "IGNORED");
    private static final Set<String> SENSITIVE_PARAMS = Set.of(
            "token", "session", "sessiontoken", "password", "secret", "key", "auth"
    );
    private static final Pattern BEARER_PATTERN = Pattern.compile("(?i)Bearer\\s+[A-Za-z0-9._\\-~+/=]+");
    private static final Duration ALERT_COOLDOWN = Duration.ofMinutes(15);
    private static final int MAX_CLIENT_REPORTS_PER_MINUTE_PER_IP = 20;

    public record ClientErrorReport(
            String source,
            String errorType,
            String message,
            String stackTrace,
            String path,
            Integer httpStatus,
            String errorId,
            String userLabel
    ) {
    }

    public record ErrorSummary(
            long openCount,
            long openBackend500,
            long openFrontend,
            long last24hCount
    ) {
    }

    private static final class IpRateWindow {
        final long windowStartMs;
        final AtomicInteger count = new AtomicInteger(1);

        IpRateWindow(long windowStartMs) {
            this.windowStartMs = windowStartMs;
        }
    }

    private final RuntimeErrorLogWriter logWriter;
    private final RuntimeErrorLogRepository repository;
    private final String telegramBotToken;
    private final String telegramChatId;

    private final Map<String, Instant> alertCooldownMap = new ConcurrentHashMap<>();
    private final Map<String, IpRateWindow> clientIpWindows = new ConcurrentHashMap<>();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(4))
            .build();

    public RuntimeErrorMonitorService(
            RuntimeErrorLogWriter logWriter,
            RuntimeErrorLogRepository repository,
            @Value("${app.alert.telegram-bot-token:}") String telegramBotToken,
            @Value("${app.alert.telegram-chat-id:}") String telegramChatId
    ) {
        this.logWriter = logWriter;
        this.repository = repository;
        this.telegramBotToken = telegramBotToken == null ? "" : telegramBotToken.trim();
        this.telegramChatId = telegramChatId == null ? "" : telegramChatId.trim();
    }

    public void recordBackend500(String errorId, Throwable ex, HttpServletRequest request) {
        try {
            Throwable root = unwrapRootCause(ex);
            String errorType = truncate(root != null ? root.getClass().getSimpleName() : "Exception", 200);
            String rawMsg = (root != null && root.getMessage() != null && !root.getMessage().isBlank())
                    ? root.getMessage()
                    : (ex != null ? ex.getMessage() : "Unhandled server error");
            String message = sanitizeText(rawMsg, 2000);
            String stack = formatStackTrace(ex);
            String method = request != null ? truncate(request.getMethod(), 12) : null;
            String path = request != null ? sanitizePath(request.getRequestURI(), request.getQueryString()) : "/";
            String ua = request != null ? truncate(request.getHeader("User-Agent"), 500) : null;
            String ip = extractClientIp(request);

            String fingerprint = computeFingerprint("BACKEND_500", errorType, path, message);
            RuntimeErrorLogEntity saved = logWriter.upsertOpenLog(
                    fingerprint, "BACKEND_500", "ERROR", truncate(errorId, 32),
                    500, method, path, errorType, message, stack, null, ua, ip
            );
            maybeDispatchTelegramAlert(saved);
        } catch (Throwable t) {
            log.warn("[KARAOKE-MONITOR] Failed to persist backend 500 log: {}", t.getMessage());
        }
    }

    public RuntimeErrorLogEntity recordClientError(ClientErrorReport req, HttpServletRequest httpReq) {
        try {
            if (req == null) {
                return null;
            }
            String ip = extractClientIp(httpReq);
            if (!allowClientIp(ip)) {
                return null;
            }
            String message = sanitizeText(req.message(), 2000);
            String stack = sanitizeText(req.stackTrace(), 8000);
            String path = sanitizePath(req.path(), null);
            if (isBenignClientNoise(message, stack, path)) {
                return null;
            }
            String source = (req.source() != null && ALLOWED_CLIENT_SOURCES.contains(req.source().trim()))
                    ? req.source().trim()
                    : "FRONTEND_JS";
            String errorType = truncate(
                    (req.errorType() == null || req.errorType().isBlank()) ? "ClientError" : req.errorType(),
                    200
            );
            Integer httpStatus = req.httpStatus();
            if (httpStatus != null && (httpStatus < 100 || httpStatus > 599)) {
                httpStatus = null;
            }
            String ua = httpReq != null ? truncate(httpReq.getHeader("User-Agent"), 500) : null;
            String userLabel = sanitizeText(req.userLabel(), 120);
            String fingerprint = computeFingerprint(source, errorType, path, message);

            RuntimeErrorLogEntity saved = logWriter.upsertOpenLog(
                    fingerprint, source, "ERROR", truncate(req.errorId(), 32),
                    httpStatus, null, path, errorType, message, stack, userLabel, ua, ip
            );
            maybeDispatchTelegramAlert(saved);
            return saved;
        } catch (Throwable t) {
            log.warn("[KARAOKE-MONITOR] Failed to persist client error log: {}", t.getMessage());
            return null;
        }
    }

    @Transactional(readOnly = true)
    public Page<RuntimeErrorLogEntity> listLogs(String status, String source, String q, int page, int size) {
        String normStatus = (status == null || status.isBlank() || "ALL".equalsIgnoreCase(status))
                ? null
                : status.trim().toUpperCase(Locale.ROOT);
        if (normStatus != null && !ALLOWED_STATUSES.contains(normStatus)) {
            throw new AppException(HttpStatus.BAD_REQUEST, "INVALID_STATUS");
        }
        String normSourcePrefix = null;
        if (source != null && !source.isBlank() && !"ALL".equalsIgnoreCase(source)) {
            String upper = source.trim().toUpperCase(Locale.ROOT);
            normSourcePrefix = "FRONTEND".equals(upper) ? "FRONTEND_" : upper;
        }
        String normQ = (q == null || q.isBlank()) ? null : q.trim();
        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, Math.min(100, size));
        return repository.search(normStatus, normSourcePrefix, normQ, PageRequest.of(safePage, safeSize));
    }

    @Transactional(readOnly = true)
    public ErrorSummary getSummary() {
        return new ErrorSummary(
                repository.countByStatus("OPEN"),
                repository.countByStatusAndSource("OPEN", "BACKEND_500"),
                repository.countByStatusAndSourceStartingWith("OPEN", "FRONTEND_"),
                repository.countByLastSeenAtAfter(OffsetDateTime.now().minusHours(24))
        );
    }

    @Transactional
    public RuntimeErrorLogEntity updateStatus(Long id, String rawStatus, String resolutionNote, String actor) {
        RuntimeErrorLogEntity entry = repository.findById(id)
                .orElseThrow(() -> new AppException(HttpStatus.NOT_FOUND, "NOT_FOUND"));
        String targetStatus = rawStatus == null ? "" : rawStatus.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_STATUSES.contains(targetStatus)) {
            throw new AppException(HttpStatus.BAD_REQUEST, "INVALID_STATUS");
        }
        entry.setStatus(targetStatus);
        if ("OPEN".equals(targetStatus)) {
            entry.setResolvedBy(null);
            entry.setResolvedAt(null);
            entry.setResolutionNote(null);
        } else {
            entry.setResolvedBy(truncate(actor, 120));
            entry.setResolvedAt(OffsetDateTime.now());
            entry.setResolutionNote(truncate(resolutionNote, 1000));
        }
        return repository.save(entry);
    }

    @Transactional
    public int resolveAllOpen(String note, String actor) {
        String safeNote = (note == null || note.isBlank()) ? "Đã đóng hàng loạt bởi Admin" : truncate(note, 1000);
        return repository.resolveAllOpen(truncate(actor, 120), OffsetDateTime.now(), safeNote);
    }

    private boolean allowClientIp(String ip) {
        String key = (ip == null || ip.isBlank()) ? "unknown" : ip;
        long now = System.currentTimeMillis();
        if (clientIpWindows.size() > 5000) {
            clientIpWindows.entrySet().removeIf(e -> now - e.getValue().windowStartMs > 120_000L);
        }
        IpRateWindow w = clientIpWindows.compute(key, (k, cur) -> {
            if (cur == null || now - cur.windowStartMs > 60_000L) {
                return new IpRateWindow(now);
            }
            cur.count.incrementAndGet();
            return cur;
        });
        return w.count.get() <= MAX_CLIENT_REPORTS_PER_MINUTE_PER_IP;
    }

    private void maybeDispatchTelegramAlert(RuntimeErrorLogEntity saved) {
        if (saved == null || telegramBotToken.isBlank() || telegramChatId.isBlank()) {
            return;
        }
        int count = Math.max(1, saved.getOccurrenceCount());
        if (count != 1 && count != 10 && count != 50) {
            return;
        }
        Instant now = Instant.now();
        Instant prev = alertCooldownMap.get(saved.getFingerprint());
        if (prev != null && Duration.between(prev, now).compareTo(ALERT_COOLDOWN) < 0) {
            return;
        }
        alertCooldownMap.put(saved.getFingerprint(), now);
        CompletableFuture.runAsync(() -> {
            try {
                String text = String.format(
                        "🚨 Karaoke Battle [%s] (x%d)\n• Type: %s\n• Path: %s\n• ErrorId: %s\n• Msg: %s",
                        safeNonBlank(saved.getSource(), "ERROR"),
                        count,
                        truncate(safeNonBlank(saved.getErrorType(), "Error"), 80),
                        truncate(safeNonBlank(saved.getPath(), "/"), 140),
                        safeNonBlank(saved.getErrorId(), "—"),
                        truncate(safeNonBlank(saved.getMessage(), "—"), 280)
                );
                String body = "{\"chat_id\":" + jsonString(telegramChatId)
                        + ",\"text\":" + jsonString(text)
                        + ",\"disable_web_page_preview\":true}";
                HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create("https://api.telegram.org/bot" + telegramBotToken + "/sendMessage"))
                        .timeout(Duration.ofSeconds(5))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8))
                        .build();
                httpClient.send(req, HttpResponse.BodyHandlers.discarding());
            } catch (Exception e) {
                log.warn("[KARAOKE-MONITOR] Telegram alert failed: {}", e.getMessage());
            }
        });
    }

    static boolean isBenignClientNoise(String message, String stack, String path) {
        String m = message == null ? "" : message.toLowerCase(Locale.ROOT);
        String s = stack == null ? "" : stack.toLowerCase(Locale.ROOT);
        String p = path == null ? "" : path.toLowerCase(Locale.ROOT);
        if (m.isBlank() && s.isBlank()) return true;
        if (m.contains("resizeobserver loop")) return true;
        if (s.contains("chrome-extension://") || s.contains("moz-extension://") || s.contains("safari-extension://")) {
            return true;
        }
        if ("script error.".equals(m.trim()) && s.isBlank()) return true;
        if (m.contains("aborterror") || m.contains("err_canceled")) return true;
        return p.contains("/api/telemetry/");
    }

    static String computeFingerprint(String source, String errorType, String path, String message) {
        String firstLine = "";
        if (message != null) {
            int nl = message.indexOf('\n');
            firstLine = (nl >= 0 ? message.substring(0, nl) : message).trim();
            if (firstLine.length() > 160) firstLine = firstLine.substring(0, 160);
        }
        String raw = safeNonBlank(source, "ERR") + "|" + safeNonBlank(errorType, "Error") + "|"
                + safeNonBlank(path, "/") + "|" + firstLine;
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(raw.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte b : digest) hex.append(String.format("%02x", b));
            return hex.toString();
        } catch (Exception e) {
            return Integer.toHexString(raw.hashCode());
        }
    }

    static String sanitizeText(String raw, int maxLen) {
        if (raw == null) return null;
        return truncate(BEARER_PATTERN.matcher(raw).replaceAll("Bearer [REDACTED]").trim(), maxLen);
    }

    static String sanitizePath(String uri, String query) {
        if (uri == null || uri.isBlank()) return "/";
        String base = uri.trim();
        int qIdx = base.indexOf('?');
        String cleanUri = qIdx >= 0 ? base.substring(0, qIdx) : base;
        String q = (qIdx >= 0 && qIdx + 1 < base.length()) ? base.substring(qIdx + 1) : query;
        if (q == null || q.isBlank()) return truncate(cleanUri, 500);
        StringBuilder safe = new StringBuilder();
        for (String part : q.split("&")) {
            int eq = part.indexOf('=');
            String name = eq >= 0 ? part.substring(0, eq) : part;
            if (SENSITIVE_PARAMS.contains(name.toLowerCase(Locale.ROOT))) continue;
            if (!safe.isEmpty()) safe.append('&');
            safe.append(part);
        }
        return safe.isEmpty() ? truncate(cleanUri, 500) : truncate(cleanUri + "?" + safe, 500);
    }

    private static Throwable unwrapRootCause(Throwable ex) {
        Throwable cur = ex;
        int depth = 0;
        while (cur != null && cur.getCause() != null && cur.getCause() != cur && depth < 12) {
            cur = cur.getCause();
            depth++;
        }
        return cur;
    }

    private static String formatStackTrace(Throwable ex) {
        if (ex == null) return null;
        StringWriter sw = new StringWriter();
        ex.printStackTrace(new PrintWriter(sw));
        return sanitizeText(sw.toString(), 8000);
    }

    private static String extractClientIp(HttpServletRequest req) {
        if (req == null) return null;
        String xff = req.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank() && !"unknown".equalsIgnoreCase(xff)) {
            return truncate(xff.split(",")[0].trim(), 64);
        }
        return truncate(req.getRemoteAddr(), 64);
    }

    private static String safeNonBlank(String val, String fallback) {
        return (val == null || val.isBlank()) ? fallback : val.trim();
    }

    private static String truncate(String val, int maxLen) {
        if (val == null) return null;
        return val.length() <= maxLen ? val : val.substring(0, maxLen);
    }

    private static String jsonString(String val) {
        return "\"" + val
                .replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "") + "\"";
    }
}
