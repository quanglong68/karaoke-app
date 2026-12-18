package com.karaoke.backend.service;

import com.karaoke.backend.config.ApiExceptionHandler;
import com.karaoke.backend.persistence.RuntimeErrorLogEntity;
import com.karaoke.backend.persistence.RuntimeErrorLogRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;

import java.time.OffsetDateTime;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RuntimeErrorMonitorServiceTest {

    @Mock
    private RuntimeErrorLogRepository repository;

    private RuntimeErrorLogWriter writer;
    private RuntimeErrorMonitorService service;

    @BeforeEach
    void setUp() {
        writer = new RuntimeErrorLogWriter(repository);
        service = new RuntimeErrorMonitorService(writer, repository, "", "");
    }

    @Test
    void recordClientError_filtersBenignNoiseAndDeduplicatesOpenErrors() {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/telemetry/client-errors");

        assertThat(service.recordClientError(
                new RuntimeErrorMonitorService.ClientErrorReport(
                        "FRONTEND_JS", "Error", "ResizeObserver loop limit exceeded", null, "/room/abc", null, null, null),
                req)).isNull();

        when(repository.findFirstByFingerprintAndStatusOrderByLastSeenAtDesc(anyString(), eq("OPEN")))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(existingEntity()));
        when(repository.save(any(RuntimeErrorLogEntity.class))).thenAnswer(inv -> {
            RuntimeErrorLogEntity e = inv.getArgument(0);
            if (e.getId() == null) e.setId(1L);
            return e;
        });

        var report = new RuntimeErrorMonitorService.ClientErrorReport(
                "FRONTEND_JS", "TypeError", "AudioContext failed", null, "/solo?token=abc&mode=fast", null, null, "Singer");

        RuntimeErrorLogEntity first = service.recordClientError(report, req);
        assertThat(first).isNotNull();
        assertThat(first.getOccurrenceCount()).isEqualTo(1);
        assertThat(first.getPath()).isEqualTo("/solo?mode=fast");

        RuntimeErrorLogEntity second = service.recordClientError(report, req);
        assertThat(second).isNotNull();
        assertThat(second.getOccurrenceCount()).isEqualTo(2);
    }

    @Test
    void apiExceptionHandler_recordsUnexpected500SafelyAndExposesErrorId() {
        RuntimeErrorMonitorService throwingMonitor = mock(RuntimeErrorMonitorService.class);
        doThrow(new RuntimeException("monitor failed")).when(throwingMonitor).recordBackend500(any(), any(), any());

        ApiExceptionHandler handler = new ApiExceptionHandler(throwingMonitor);
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/rooms/bad");
        var resp = handler.handleUnexpected(new IllegalStateException("boom"), req);
        assertThat(resp.getStatusCode().value()).isEqualTo(500);
        assertThat(resp.getBody()).containsKey("errorId");
        assertThat(resp.getBody().get("code")).isEqualTo("INTERNAL_ERROR");

        // No-arg constructor compatibility check
        ApiExceptionHandler noArg = new ApiExceptionHandler();
        assertThat(noArg.handleUnexpected(new RuntimeException("x"), req).getStatusCode().value()).isEqualTo(500);
    }

    private static RuntimeErrorLogEntity existingEntity() {
        RuntimeErrorLogEntity e = new RuntimeErrorLogEntity();
        e.setId(1L);
        e.setFingerprint("fp");
        e.setSource("FRONTEND_JS");
        e.setErrorType("TypeError");
        e.setPath("/solo?mode=fast");
        e.setMessage("AudioContext failed");
        e.setOccurrenceCount(1);
        e.setStatus("OPEN");
        e.setFirstSeenAt(OffsetDateTime.now().minusSeconds(10));
        e.setLastSeenAt(OffsetDateTime.now().minusSeconds(10));
        return e;
    }
}
