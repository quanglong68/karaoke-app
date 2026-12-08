package com.karaoke.backend.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.karaoke.backend.exception.AppException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;

@Service
public class GoogleIdTokenVerifierService {

    private static final Logger log = LoggerFactory.getLogger(GoogleIdTokenVerifierService.class);
    private static final Set<String> VALID_ISSUERS = Set.of(
            "https://accounts.google.com",
            "accounts.google.com"
    );

    public record GoogleIdentity(
            String sub,
            String email,
            String name,
            String picture) {
    }

    private final String googleClientId;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient;

    public GoogleIdTokenVerifierService(
            @Value("${app.player.google-client-id:}") String googleClientId) {
        this.googleClientId = googleClientId == null ? "" : googleClientId.trim();
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(6))
                .build();
    }

    public String getGoogleClientId() {
        return googleClientId;
    }

    public boolean isConfigured() {
        return !googleClientId.isEmpty();
    }

    public GoogleIdentity verify(String idToken) {
        if (!isConfigured()) {
            throw AppException.unavailable("GOOGLE_AUTH_NOT_CONFIGURED");
        }
        if (idToken == null || idToken.isBlank() || idToken.length() > 8192) {
            throw AppException.unauthorized("INVALID_GOOGLE_TOKEN");
        }

        try {
            String url = "https://oauth2.googleapis.com/tokeninfo?id_token="
                    + URLEncoder.encode(idToken.trim(), StandardCharsets.UTF_8);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(8))
                    .GET()
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                log.warn("Google tokeninfo rejected token with HTTP {}", response.statusCode());
                throw AppException.unauthorized("INVALID_GOOGLE_TOKEN");
            }

            JsonNode json = objectMapper.readTree(response.body());
            String aud = json.path("aud").asText("");
            String iss = json.path("iss").asText("");
            String sub = json.path("sub").asText("");
            String email = json.path("email").asText("");
            String emailVerified = json.path("email_verified").asText("");
            long exp = json.path("exp").asLong(0L);

            if (!googleClientId.equals(aud)
                    || !VALID_ISSUERS.contains(iss)
                    || sub.isBlank()
                    || exp <= Instant.now().getEpochSecond()) {
                log.warn("Google ID token failed claim verification (aud/iss/sub/exp)");
                throw AppException.unauthorized("INVALID_GOOGLE_TOKEN");
            }
            if (!email.isBlank() && !"true".equalsIgnoreCase(emailVerified)) {
                log.warn("Google ID token email is not verified");
                throw AppException.unauthorized("INVALID_GOOGLE_TOKEN");
            }

            String name = json.path("name").asText("");
            String picture = json.path("picture").asText("");
            return new GoogleIdentity(
                    sub.trim(),
                    email.isBlank() ? null : email.trim().toLowerCase(),
                    name.isBlank() ? null : name.trim(),
                    picture.isBlank() ? null : picture.trim()
            );
        } catch (AppException e) {
            throw e;
        } catch (Exception e) {
            log.warn("Google token verification error: {}", e.getMessage());
            throw AppException.unauthorized("INVALID_GOOGLE_TOKEN");
        }
    }
}
