package com.karaoke.backend.model;

import java.util.List;

public record RoomView(
        String roomId,
        String roomName,
        GameState gameState,
        int playerCount,
        int maxPlayers,
        String upcomingVideoUrl,
        boolean vipRoom,
        List<User> players,
        ActiveRoundState activeRound,
        List<SocketMessage> recentMessages) {

    private static final long CHAT_REPLAY_GRACE_MS = 2_000L;

    public RoomView(
            String roomId,
            String roomName,
            GameState gameState,
            int playerCount,
            int maxPlayers,
            String upcomingVideoUrl) {
        this(roomId, roomName, gameState, playerCount, maxPlayers, upcomingVideoUrl, false, null, null, null);
    }

    public RoomView(
            String roomId,
            String roomName,
            GameState gameState,
            int playerCount,
            int maxPlayers,
            String upcomingVideoUrl,
            boolean vipRoom) {
        this(roomId, roomName, gameState, playerCount, maxPlayers, upcomingVideoUrl, vipRoom, null, null, null);
    }

    public RoomView(
            String roomId,
            String roomName,
            GameState gameState,
            int playerCount,
            int maxPlayers,
            String upcomingVideoUrl,
            boolean vipRoom,
            List<User> players,
            ActiveRoundState activeRound) {
        this(roomId, roomName, gameState, playerCount, maxPlayers, upcomingVideoUrl, vipRoom, players, activeRound,
                List.of());
    }

    public static RoomView from(Room room) {
        return from(room, null);
    }

    public static RoomView from(Room room, User viewer) {
        synchronized (room) {
            Song upcoming = room.getUpcomingSong();
            List<User> playersSnapshot = List.copyOf(room.getUsers());
            ActiveRoundState roundState = buildActiveRoundState(room);
            List<SocketMessage> recent = viewer != null
                    ? room.getChatMessagesSince(Math.max(0L, viewer.getJoinedAtEpochMs() - CHAT_REPLAY_GRACE_MS))
                    : List.of();
            return new RoomView(
                    room.getRoomId(),
                    room.getRoomName(),
                    room.getGameState(),
                    playersSnapshot.size(),
                    room.settingsOrDefault().maxPlayers(),
                    upcoming != null ? upcoming.getVideoUrl() : null,
                    room.isVipRoom(),
                    playersSnapshot,
                    roundState,
                    recent);
        }
    }

    /**
     * Public lobby listing: shows who is playing, not which media the room will use.
     * The upcoming video URL, member roster and active round state are only sent to
     * authenticated room members after join/rejoin.
     */
    public static RoomView summary(Room room) {
        return new RoomView(
                room.getRoomId(),
                room.getRoomName(),
                room.getGameState(),
                room.getUsers().size(),
                room.settingsOrDefault().maxPlayers(),
                null,
                room.isVipRoom(),
                null,
                null,
                null);
    }

    private static ActiveRoundState buildActiveRoundState(Room room) {
        GameState state = room.getGameState();
        if (state == null || state == GameState.LOBBY) {
            return null;
        }
        long now = System.currentTimeMillis();
        GameSettings settings = room.settingsOrDefault();
        Song currentSong = room.getCurrentSong();
        Song upcoming = room.getUpcomingSong();

        String songName = currentSong != null ? currentSong.getSongName() : null;
        Double listenDuration = currentSong != null ? currentSong.getListenDuration() : null;
        Double elapsedSegmentSeconds = null;
        MusicInfo musicInfo = null;

        if (currentSong != null) {
            if (state == GameState.PLAY_SEGMENT) {
                long segStart = room.getSegmentStartEpochMillis();
                double rawElapsed = segStart > 0L ? Math.max(0.0, (now - segStart) / 1000.0) : 0.0;
                double clampedElapsed = currentSong.getListenDuration() > 0.0
                        ? Math.min(rawElapsed, currentSong.getListenDuration())
                        : rawElapsed;
                elapsedSegmentSeconds = clampedElapsed;
                musicInfo = new MusicInfo(
                        currentSong.getVideoUrl(),
                        clampedElapsed,
                        now,
                        true,
                        upcoming != null ? upcoming.getVideoUrl() : null,
                        currentSong.getId(),
                        upcoming != null ? upcoming.getId() : null);
            } else {
                musicInfo = new MusicInfo(
                        currentSong.getVideoUrl(),
                        0.0,
                        now,
                        false,
                        upcoming != null ? upcoming.getVideoUrl() : null,
                        currentSong.getId(),
                        upcoming != null ? upcoming.getId() : null);
            }
        }

        String currentSongLyrics = (currentSong != null
                && (state == GameState.PERFORMANCE || state == GameState.PERFORMANCE_EVALUATION))
                        ? currentSong.getOriginalLyrics()
                        : null;

        User performer = room.getCurrentPerformanceUser();

        Integer remainingPerformanceSeconds = null;
        if (state == GameState.PERFORMANCE) {
            int totalPerfSec = settings.performanceSeconds();
            long perfStart = room.getPerformanceStartEpochMillis();
            if (perfStart > 0L) {
                long remainingMs = Math.max(0L, settings.performanceSecondsMillis() - (now - perfStart));
                remainingPerformanceSeconds = (int) Math.min(totalPerfSec, Math.ceil(remainingMs / 1000.0));
            } else {
                remainingPerformanceSeconds = totalPerfSec;
            }
        }

        Integer remainingCountdownSeconds = null;
        if (state == GameState.COUNTDOWN) {
            int totalCdSec = settings.countdownSeconds();
            long cdStart = room.getCountdownStartEpochMillis();
            if (cdStart > 0L) {
                long remainingMs = Math.max(0L, totalCdSec * 1000L - (now - cdStart));
                remainingCountdownSeconds = (int) Math.max(1L, Math.min(totalCdSec, Math.ceil(remainingMs / 1000.0)));
            } else {
                remainingCountdownSeconds = totalCdSec;
            }
        }

        String notification = state == GameState.SCORE_SHOW ? room.getLastNotification() : null;
        String noWinnerMessage = (state == GameState.BATTLE || state == GameState.COUNTDOWN)
                ? room.getLastNoWinnerMessage()
                : null;

        return new ActiveRoundState(
                musicInfo,
                songName,
                listenDuration,
                elapsedSegmentSeconds,
                currentSongLyrics,
                performer,
                remainingPerformanceSeconds,
                remainingCountdownSeconds,
                notification,
                noWinnerMessage);
    }
}
