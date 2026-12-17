package com.karaoke.backend.model;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@AllArgsConstructor
@NoArgsConstructor
@Data
public class User {
    private String userId;
    private String userName;
    private int score = 0;
    @JsonProperty("isHost")
    private boolean isHost;
    @JsonProperty("isReady")
    private boolean isReady;
    private String badge = "NONE"; // NONE | VIP_HOST | SUPPORTER | PREMIUM
    private String accountId;
    private String avatarUrl;
    @JsonProperty("isGuest")
    private boolean isGuest = true;
    private long joinedAtEpochMs = System.currentTimeMillis();

    public User(String userId, String userName, int score, boolean isHost, boolean isReady) {
        this(userId, userName, score, isHost, isReady, "NONE", null, null, true, System.currentTimeMillis());
    }

    public User(String userId, String userName, int score, boolean isHost, boolean isReady, String badge) {
        this(userId, userName, score, isHost, isReady, badge, null, null, true, System.currentTimeMillis());
    }

    public User(String userId, String userName, int score, boolean isHost, boolean isReady, String badge,
            String accountId, String avatarUrl, boolean isGuest) {
        this(userId, userName, score, isHost, isReady, badge, accountId, avatarUrl, isGuest, System.currentTimeMillis());
    }
}
