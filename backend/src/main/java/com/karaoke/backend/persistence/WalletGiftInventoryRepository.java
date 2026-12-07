package com.karaoke.backend.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface WalletGiftInventoryRepository extends JpaRepository<WalletGiftInventoryEntity, Long> {

    List<WalletGiftInventoryEntity> findByWalletCodeIgnoreCase(String walletCode);

    Optional<WalletGiftInventoryEntity> findByWalletCodeIgnoreCaseAndGiftId(String walletCode, String giftId);
}
