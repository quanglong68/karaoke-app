package com.karaoke.backend.persistence;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface UserWalletRepository extends JpaRepository<UserWalletEntity, String> {

    Optional<UserWalletEntity> findByWalletCodeIgnoreCase(String walletCode);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from UserWalletEntity w where upper(w.walletCode) = upper(:walletCode)")
    Optional<UserWalletEntity> findByWalletCodeForUpdate(@Param("walletCode") String walletCode);
}
