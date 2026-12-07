package com.karaoke.backend.persistence;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.OffsetDateTime;

@Entity
@Table(
        name = "wallet_gift_inventory",
        uniqueConstraints = @UniqueConstraint(name = "uk_wallet_gift_item", columnNames = {"wallet_code", "gift_id"})
)
@Getter
@Setter
@NoArgsConstructor
public class WalletGiftInventoryEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "wallet_code", nullable = false, length = 12)
    private String walletCode;

    @Column(name = "gift_id", nullable = false, length = 32)
    private String giftId;

    @Column(name = "quantity", nullable = false)
    private int quantity;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;
}
