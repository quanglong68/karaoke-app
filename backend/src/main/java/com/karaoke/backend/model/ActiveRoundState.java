package com.karaoke.backend.model;

/**
 * Snapshot of the active round sent to members on join/rejoin so a browser
 * refresh during an ongoing phase restores playback, lyrics, singer lock and
 * remaining timers without waiting for the next phase transition.
 */
public record ActiveRoundState(
        MusicInfo musicInfo,
        String songName,
        Double listenDuration,
        Double elapsedSegmentSeconds,
        String currentSongLyrics,
        User currentPerformanceUser,
        Integer remainingPerformanceSeconds,
        Integer remainingCountdownSeconds,
        String notification,
        String noWinnerMessage) {
}
