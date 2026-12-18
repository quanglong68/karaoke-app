package com.karaoke.backend.persistence;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.OffsetDateTime;

@Entity
@Table(name = "runtime_error_logs")
@Getter
@Setter
@NoArgsConstructor
public class RuntimeErrorLogEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 64)
    private String fingerprint;

    @Column(nullable = false, length = 30)
    private String source;

    @Column(nullable = false, length = 16)
    private String severity = "ERROR";

    @Column(name = "error_id", length = 32)
    private String errorId;

    @Column(name = "http_status")
    private Integer httpStatus;

    @Column(name = "http_method", length = 12)
    private String httpMethod;

    @Column(length = 500)
    private String path;

    @Column(name = "error_type", length = 200)
    private String errorType;

    @Column(columnDefinition = "TEXT")
    private String message;

    @Column(name = "stack_trace", columnDefinition = "TEXT")
    private String stackTrace;

    @Column(name = "user_label", length = 120)
    private String userLabel;

    @Column(name = "user_agent", length = 500)
    private String userAgent;

    @Column(name = "client_ip", length = 64)
    private String clientIp;

    @Column(name = "occurrence_count", nullable = false)
    private int occurrenceCount = 1;

    @Column(nullable = false, length = 20)
    private String status = "OPEN";

    @Column(name = "resolved_by", length = 120)
    private String resolvedBy;

    @Column(name = "resolved_at")
    private OffsetDateTime resolvedAt;

    @Column(name = "resolution_note", columnDefinition = "TEXT")
    private String resolutionNote;

    @Column(name = "first_seen_at", nullable = false, updatable = false)
    private OffsetDateTime firstSeenAt;

    @Column(name = "last_seen_at", nullable = false)
    private OffsetDateTime lastSeenAt;

    @PrePersist
    protected void onCreate() {
        OffsetDateTime now = OffsetDateTime.now();
        if (firstSeenAt == null) {
            firstSeenAt = now;
        }
        if (lastSeenAt == null) {
            lastSeenAt = now;
        }
        if (status == null || status.isBlank()) {
            status = "OPEN";
        }
        if (severity == null || severity.isBlank()) {
            severity = "ERROR";
        }
        if (occurrenceCount < 1) {
            occurrenceCount = 1;
        }
    }
}
