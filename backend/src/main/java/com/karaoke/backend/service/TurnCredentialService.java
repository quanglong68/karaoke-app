package com.karaoke.backend.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;

@Service
public class TurnCredentialService {

    private static final String HMAC_SHA1 = "HmacSHA1";
    private static final List<String> DEFAULT_STUN_URLS = List.of(
            "stun:stun.l.google.com:19302",
            "stun:stun.cloudflare.com:3478");

    public record IceServerConfig(
            List<String> urls,
            String username,
            String credential) {
    }

    private final List<String> turnUrls;
    private final String turnSecret;
    private final long ttlSeconds;

    public TurnCredentialService(
            @Value("${app.rtc.turn-urls:}") String turnUrlsRaw,
            @Value("${app.rtc.turn-secret:}") String turnSecret,
            @Value("${app.rtc.turn-ttl-seconds:43200}") long ttlSeconds) {
        this.turnUrls = parseUrls(turnUrlsRaw);
        this.turnSecret = turnSecret == null ? "" : turnSecret.trim();
        this.ttlSeconds = Math.max(300L, Math.min(86_400L, ttlSeconds));
    }

    public List<IceServerConfig> buildIceServers() {
        List<IceServerConfig> servers = new ArrayList<>();
        servers.add(new IceServerConfig(DEFAULT_STUN_URLS, null, null));

        if (!turnUrls.isEmpty() && !turnSecret.isEmpty()) {
            long expiryEpoch = Instant.now().getEpochSecond() + ttlSeconds;
            String username = expiryEpoch + ":karaoke";
            String credential = computeHmacBase64(username, turnSecret);
            servers.add(new IceServerConfig(turnUrls, username, credential));
        }
        return servers;
    }

    private static List<String> parseUrls(String raw) {
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty() && (s.startsWith("turn:") || s.startsWith("turns:") || s.startsWith("stun:")))
                .toList();
    }

    private static String computeHmacBase64(String data, String secret) {
        try {
            Mac mac = Mac.getInstance(HMAC_SHA1);
            SecretKeySpec keySpec = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), HMAC_SHA1);
            mac.init(keySpec);
            byte[] rawHmac = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(rawHmac);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to sign TURN credentials", e);
        }
    }
}
