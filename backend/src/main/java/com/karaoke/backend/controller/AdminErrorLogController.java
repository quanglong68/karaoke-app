package com.karaoke.backend.controller;

import com.karaoke.backend.persistence.RuntimeErrorLogEntity;
import com.karaoke.backend.service.RuntimeErrorMonitorService;
import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/admin/error-logs")
public class AdminErrorLogController {

    public record UpdateErrorStatusBody(String status, String resolutionNote) {
    }

    private final RuntimeErrorMonitorService monitorService;

    public AdminErrorLogController(RuntimeErrorMonitorService monitorService) {
        this.monitorService = monitorService;
    }

    @GetMapping
    public ResponseEntity<Page<RuntimeErrorLogEntity>> list(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String source,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "15") int size
    ) {
        return ResponseEntity.ok(monitorService.listLogs(status, source, q, page, size));
    }

    @GetMapping("/summary")
    public ResponseEntity<RuntimeErrorMonitorService.ErrorSummary> summary() {
        return ResponseEntity.ok(monitorService.getSummary());
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<RuntimeErrorLogEntity> updateStatus(
            @PathVariable Long id,
            @RequestBody UpdateErrorStatusBody body,
            Authentication authentication
    ) {
        String actor = AdminControllerSupport.actorName(authentication);
        String nextStatus = body != null ? body.status() : "";
        String note = body != null ? body.resolutionNote() : null;
        return ResponseEntity.ok(monitorService.updateStatus(id, nextStatus, note, actor));
    }

    @PostMapping("/resolve-all")
    public ResponseEntity<Map<String, Integer>> resolveAll(
            @RequestBody(required = false) Map<String, String> body,
            Authentication authentication
    ) {
        String actor = AdminControllerSupport.actorName(authentication);
        String note = body != null ? body.get("resolutionNote") : null;
        return ResponseEntity.ok(Map.of("resolvedCount", monitorService.resolveAllOpen(note, actor)));
    }
}
