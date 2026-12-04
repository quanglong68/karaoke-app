package com.karaoke.backend.persistence;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.Optional;

public interface PaymentOrderRepository extends JpaRepository<PaymentOrderEntity, Long> {

    Optional<PaymentOrderEntity> findByOrderCodeIgnoreCase(String orderCode);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from PaymentOrderEntity o where upper(o.orderCode) = upper(:orderCode)")
    Optional<PaymentOrderEntity> findByOrderCodeForUpdate(@Param("orderCode") String orderCode);

    @Query("select coalesce(sum(o.amountVnd), 0) from PaymentOrderEntity o where o.status = 'PAID' and o.paidAt >= :since")
    long sumPaidAmountSince(@Param("since") OffsetDateTime since);
}
