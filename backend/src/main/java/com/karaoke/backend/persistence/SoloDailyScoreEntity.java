package com.karaoke.backend.persistence;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;
import java.time.OffsetDateTime;

@Entity
@Table(name = "solo_daily_scores")
@Getter
@Setter
@NoArgsConstructor
public class SoloDailyScoreEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "challenge_date", nullable = false)
    private LocalDate challengeDate;

    @Column(name = "player_name", nullable = false, length = 24)
    private String playerName;

    @Column(name = "avatar_seed", nullable = false, length = 36)
    private String avatarSeed;

    @Column(name = "total_score", nullable = false)
    private double totalScore;

    @Column(name = "songs_completed", nullable = false)
    private int songsCompleted;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;
}
