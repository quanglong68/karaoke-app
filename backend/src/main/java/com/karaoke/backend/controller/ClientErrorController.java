package com.karaoke.backend.controller;

import com.karaoke.backend.persistence.RuntimeErrorLogEntity;
import com.karaoke.backend.service.RuntimeErrorMonitorService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/telemetry/client-errors")
public class ClientErrorController {

    private final RuntimeErrorMonitorService monitorService;

    public ClientErrorController(RuntimeErrorMonitorService monitorService) {
        this.monitorService = monitorService;
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> report(
            @RequestBody(required = false) RuntimeErrorMonitorService.ClientErrorReport request,
            HttpServletRequest httpRequest
    ) {
        RuntimeErrorLogEntity saved = monitorService.recordClientError(request, httpRequest);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("recorded", saved != null);
        if (saved != null && saved.getErrorId() != null) {
            body.put("errorId", saved.getErrorId());
        }
        return ResponseEntity.accepted().body(body);
    }
}
