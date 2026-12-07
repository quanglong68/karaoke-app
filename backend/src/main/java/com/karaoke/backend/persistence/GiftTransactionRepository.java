package com.karaoke.backend.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

public interface GiftTransactionRepository extends JpaRepository<GiftTransactionEntity, Long> {
}
