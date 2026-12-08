package com.karaoke.backend.model;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

@AllArgsConstructor
@NoArgsConstructor
@Data
public class Room {
    private String roomId;
    private String roomName;
    private GameState gameState;
    private long lastActivityEpoch = System.currentTimeMillis();
    /** Snapshot of the admin config taken when the room was created. */
    private GameSettings settings;
    private boolean vipRoom = false;
    private String ownerAccountId;
    private String ownerPassCode;

    private String currentVideoId;
    private User currentPerformanceUser;
    private Song upcomingSong;

    private int currentRound = 0;

    private List<User> users = new CopyOnWriteArrayList<>();

    private Song currentSong;

    private volatile long segmentStartEpochMillis = 0L;
    private volatile long countdownStartEpochMillis = 0L;
    private volatile long performanceStartEpochMillis = 0L;
    private volatile String lastNotification;
    private volatile String lastNoWinnerMessage;

    private Set<String> playedSongIds = ConcurrentHashMap.newKeySet();
    private Map<String, Integer> buzzerCount = new ConcurrentHashMap<>();
    private Map<String, Long> buzzerLastClickAt = new ConcurrentHashMap<>();

    public void addUser(User user) {
        users.add(user);
        touch();
    }

    public void touch() {
        lastActivityEpoch = System.currentTimeMillis();
    }

    public GameSettings settingsOrDefault() {
        return settings != null ? settings : GameSettings.defaults();
    }

    public User getUserById(String userId) {
        return users.stream()
                .filter(u -> u.getUserId().equals(userId))
                .findFirst()
                .orElse(null);
    }
}
