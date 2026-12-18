import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    _resetKaraokeErrorMonitorForTests,
    isBenignKaraokeNoise,
    reportKaraokeApiServerError,
    reportKaraokeClientError,
    sanitizeKaraokePath,
} from "./errorMonitor";

describe("karaoke errorMonitor", () => {
    beforeEach(() => {
        _resetKaraokeErrorMonitorForTests();
        vi.restoreAllMocks();
    });

    it("filters noise and strips sensitive params", () => {
        expect(isBenignKaraokeNoise("ResizeObserver loop limit exceeded")).toBe(true);
        expect(isBenignKaraokeNoise("Err", "at moz-extension://id/bg.js:1:1")).toBe(true);
        expect(sanitizeKaraokePath("/room/abc?token=secret&mode=1")).toBe("/room/abc?mode=1");
    });

    it("deduplicates and prevents telemetry loop on 5xx", () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 202 }));

        expect(reportKaraokeApiServerError(400, "POST", "/api/rooms")).toBe(false);
        expect(reportKaraokeApiServerError(500, "POST", "/api/telemetry/client-errors")).toBe(false);
        expect(reportKaraokeApiServerError(500, "POST", "/api/rooms", "err99", "Internal Error")).toBe(true);
        expect(reportKaraokeApiServerError(500, "POST", "/api/rooms", "err99", "Internal Error")).toBe(false);
        expect(fetchSpy).toHaveBeenCalledTimes(1);

        for (let i = 0; i < 12; i += 1) {
            reportKaraokeClientError({
                source: "FRONTEND_JS",
                errorType: "TypeError",
                message: `Unique ${i}`,
                path: "/solo",
            });
        }
        expect(fetchSpy).toHaveBeenCalledTimes(10);
    });
});
