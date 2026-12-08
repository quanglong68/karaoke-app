package com.karaoke.backend.persistence;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.OffsetDateTime;

@Entity
@Table(name = "player_accounts")
@Getter
@Setter
@NoArgsConstructor
public class PlayerAccountEntity {

    @Id
    @Column(name = "id", nullable = false, length = 36)
    private String id;

    @Column(name = "username", nullable = false, unique = true, length = 32)
    private String username;

    @Column(name = "email", unique = true, length = 160)
    private String email;

    @Column(name = "password_hash", length = 100)
    private String passwordHash;

    @Column(name = "google_sub", unique = true, length = 128)
    private String googleSub;

    @Column(name = "display_name", nullable = false, length = 48)
    private String displayName;

    @Column(name = "avatar_url", nullable = false, length = 512)
    private String avatarUrl = "preset:mic-star";

    @Column(name = "bio", nullable = false, length = 160)
    private String bio = "";

    @Column(name = "player_tag", nullable = false, unique = true, length = 16)
    private String playerTag;

    @Column(name = "wallet_code", nullable = false, unique = true, length = 12)
    private String walletCode;

    @Column(name = "vip_expires_at")
    private OffsetDateTime vipExpiresAt;

    @Column(name = "is_premium", nullable = false)
    private boolean premium;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;
}
