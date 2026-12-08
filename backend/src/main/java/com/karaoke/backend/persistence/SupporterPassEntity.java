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
@Table(name = "supporter_passes")
@Getter
@Setter
@NoArgsConstructor
public class SupporterPassEntity {

    @Id
    @Column(name = "pass_code", nullable = false, length = 12)
    private String passCode;

    @Column(name = "pass_type", nullable = false, length = 16)
    private String passType; // PARTY_PASS | SUPPORTER_CROWN

    @Column(name = "owner_name", nullable = false, length = 32)
    private String ownerName;

    @Column(name = "amount_vnd", nullable = false)
    private int amountVnd;

    @Column(name = "message", length = 140)
    private String message;

    @Column(name = "wallet_code", length = 12)
    private String walletCode;

    @Column(name = "account_id", length = 36)
    private String accountId;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "expires_at", nullable = false)
    private OffsetDateTime expiresAt;
}
