package com.karaoke.backend.service;

import com.karaoke.backend.persistence.RuntimeErrorLogEntity;
import com.karaoke.backend.persistence.RuntimeErrorLogRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.Optional;

@Component
public class RuntimeErrorLogWriter {

    private final RuntimeErrorLogRepository repository;

    public RuntimeErrorLogWriter(RuntimeErrorLogRepository repository) {
        this.repository = repository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public RuntimeErrorLogEntity upsertOpenLog(
            String fingerprint,
            String source,
            String severity,
            String errorId,
            Integer httpStatus,
            String httpMethod,
            String path,
            String errorType,
            String message,
            String stackTrace,
            String userLabel,
            String userAgent,
            String clientIp
    ) {
        OffsetDateTime now = OffsetDateTime.now();
        Optional<RuntimeErrorLogEntity> existingOpt =
                repository.findFirstByFingerprintAndStatusOrderByLastSeenAtDesc(fingerprint, "OPEN");

        if (existingOpt.isPresent()) {
            RuntimeErrorLogEntity existing = existingOpt.get();
            existing.setOccurrenceCount(Math.max(1, existing.getOccurrenceCount()) + 1);
            existing.setLastSeenAt(now);
            if (errorId != null && !errorId.isBlank()) {
                existing.setErrorId(errorId);
            }
            if (stackTrace != null && !stackTrace.isBlank()) {
                existing.setStackTrace(stackTrace);
            }
            if (userLabel != null && !userLabel.isBlank()) {
                existing.setUserLabel(userLabel);
            }
            if (userAgent != null && !userAgent.isBlank()) {
                existing.setUserAgent(userAgent);
            }
            if (clientIp != null && !clientIp.isBlank()) {
                existing.setClientIp(clientIp);
            }
            return repository.save(existing);
        }

        RuntimeErrorLogEntity created = new RuntimeErrorLogEntity();
        created.setFingerprint(fingerprint);
        created.setSource(source);
        created.setSeverity(severity);
        created.setErrorId(errorId);
        created.setHttpStatus(httpStatus);
        created.setHttpMethod(httpMethod);
        created.setPath(path);
        created.setErrorType(errorType);
        created.setMessage(message);
        created.setStackTrace(stackTrace);
        created.setUserLabel(userLabel);
        created.setUserAgent(userAgent);
        created.setClientIp(clientIp);
        created.setOccurrenceCount(1);
        created.setStatus("OPEN");
        created.setFirstSeenAt(now);
        created.setLastSeenAt(now);
        return repository.save(created);
    }
}
