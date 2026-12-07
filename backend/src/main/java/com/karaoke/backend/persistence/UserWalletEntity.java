package com.karaoke.backend.persistence;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;
import java.time.OffsetDateTime;

@Entity
@Table(name = "user_wallets")
@Getter
@Setter
@NoArgsConstructor
public class UserWalletEntity {

    @Id
    @Column(name = "wallet_code", nullable = false, length = 12)
    private String walletCode;

    @Column(name = "display_name", nullable = false, length = 32)
    private String displayName;

    @Column(name = "coin_balance", nullable = false)
    private int coinBalance;

    @Column(name = "total_coins_earned", nullable = false)
    private int totalCoinsEarned;

    @Column(name = "total_gifts_sent", nullable = false)
    private int totalGiftsSent;

    @Column(name = "checkin_streak", nullable = false)
    private int checkinStreak;

    @Column(name = "last_checkin_date")
    private LocalDate lastCheckinDate;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;
}
