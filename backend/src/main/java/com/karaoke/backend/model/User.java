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
    private String badge = "NONE"; // NONE | VIP_HOST | SUPPORTER

    public User(String userId, String userName, int score, boolean isHost, boolean isReady) {
        this(userId, userName, score, isHost, isReady, "NONE");
    }
}
