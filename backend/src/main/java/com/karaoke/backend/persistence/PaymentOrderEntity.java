package com.karaoke.backend.persistence;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.OffsetDateTime;

@Entity
@Table(name = "payment_orders")
@Getter
@Setter
@NoArgsConstructor
public class PaymentOrderEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_code", nullable = false, unique = true, length = 32)
    private String orderCode;

    @Column(name = "order_type", nullable = false, length = 16)
    private String orderType; // PARTY_PASS | TIP

    @Column(name = "amount_vnd", nullable = false)
    private int amountVnd;

    @Column(name = "payer_name", nullable = false, length = 32)
    private String payerName;

    @Column(name = "message", length = 140)
    private String message;

    @Column(name = "room_id", length = 32)
    private String roomId;

    @Column(name = "status", nullable = false, length = 16)
    private String status = "PENDING"; // PENDING | PAID | EXPIRED

    @Column(name = "pass_code", length = 12)
    private String passCode;

    @Column(name = "wallet_code", length = 12)
    private String walletCode;

    @Column(name = "account_id", length = 36)
    private String accountId;

    @Column(name = "purpose", nullable = false, length = 24)
    private String purpose = "DONATE_DEV"; // DONATE_DEV | TOPUP_MICXU

    @Column(name = "coins_granted", nullable = false)
    private int coinsGranted;

    @Column(name = "sepay_ref", length = 64)
    private String sepayRef;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "paid_at")
    private OffsetDateTime paidAt;

    @Column(name = "expires_at", nullable = false)
    private OffsetDateTime expiresAt;
}
