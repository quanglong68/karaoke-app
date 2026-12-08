package com.karaoke.backend.exception;

import org.springframework.http.HttpStatus;

import java.util.Collections;
import java.util.Map;

public class AppException extends RuntimeException {
    private final HttpStatus status;
    private final String code;
    private final Long retryAfterSeconds;
    private final Map<String, String> meta;

    public AppException(HttpStatus status, String code) {
        this(status, code, null, Collections.emptyMap());
    }

    public AppException(HttpStatus status, String code, Long retryAfterSeconds) {
        this(status, code, retryAfterSeconds, Collections.emptyMap());
    }

    public AppException(HttpStatus status, String code, Long retryAfterSeconds, Map<String, String> meta) {
        super(code);
        this.status = status;
        this.code = code;
        this.retryAfterSeconds = retryAfterSeconds;
        this.meta = meta == null ? Collections.emptyMap() : Map.copyOf(meta);
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }

    public Long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }

    public Map<String, String> getMeta() {
        return meta;
    }

    public static AppException badRequest(String code) {
        return new AppException(HttpStatus.BAD_REQUEST, code);
    }

    public static AppException unauthorized(String code) {
        return new AppException(HttpStatus.UNAUTHORIZED, code);
    }

    public static AppException forbidden(String code) {
        return new AppException(HttpStatus.FORBIDDEN, code);
    }

    public static AppException notFound(String code) {
        return new AppException(HttpStatus.NOT_FOUND, code);
    }

    public static AppException conflict(String code) {
        return new AppException(HttpStatus.CONFLICT, code);
    }

    public static AppException conflict(String code, Map<String, String> meta) {
        return new AppException(HttpStatus.CONFLICT, code, null, meta);
    }

    public static AppException payloadTooLarge(String code) {
        return new AppException(HttpStatus.PAYLOAD_TOO_LARGE, code);
    }

    public static AppException unprocessable(String code) {
        return new AppException(HttpStatus.UNPROCESSABLE_ENTITY, code);
    }

    public static AppException tooManyRequests(String code) {
        return new AppException(HttpStatus.TOO_MANY_REQUESTS, code);
    }

    public static AppException tooManyRequests(String code, long retryAfterSeconds) {
        return new AppException(HttpStatus.TOO_MANY_REQUESTS, code, Math.max(1L, retryAfterSeconds));
    }

    public static AppException unavailable(String code) {
        return new AppException(HttpStatus.SERVICE_UNAVAILABLE, code);
    }

    public static AppException internal(String code) {
        return new AppException(HttpStatus.INTERNAL_SERVER_ERROR, code);
    }
}
