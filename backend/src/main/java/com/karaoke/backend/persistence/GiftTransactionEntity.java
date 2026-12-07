package com.karaoke.backend.persistence;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.OffsetDateTime;

@Entity
@Table(name = "gift_transactions")
@Getter
@Setter
@NoArgsConstructor
public class GiftTransactionEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "wallet_code", nullable = false, length = 12)
    private String walletCode;

    @Column(name = "room_id", length = 32)
    private String roomId;

    @Column(name = "sender_name", nullable = false, length = 32)
    private String senderName;

    @Column(name = "target_user_id", length = 64)
    private String targetUserId;

    @Column(name = "target_name", nullable = false, length = 32)
    private String targetName;

    @Column(name = "gift_id", nullable = false, length = 32)
    private String giftId;

    @Column(name = "quantity", nullable = false)
    private int quantity = 1;

    @Column(name = "coins_spent", nullable = false)
    private int coinsSpent;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;
}
