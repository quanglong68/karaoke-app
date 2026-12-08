package com.karaoke.backend.persistence;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface PlayerAccountRepository extends JpaRepository<PlayerAccountEntity, String> {

    Optional<PlayerAccountEntity> findByUsernameIgnoreCase(String username);

    Optional<PlayerAccountEntity> findByEmailIgnoreCase(String email);

    Optional<PlayerAccountEntity> findByGoogleSub(String googleSub);

    Optional<PlayerAccountEntity> findByPlayerTagIgnoreCase(String playerTag);

    Optional<PlayerAccountEntity> findByWalletCodeIgnoreCase(String walletCode);

    boolean existsByUsernameIgnoreCase(String username);

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByPlayerTagIgnoreCase(String playerTag);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from PlayerAccountEntity p where p.id = :id")
    Optional<PlayerAccountEntity> findByIdForUpdate(@Param("id") String id);

    @Query("""
            select p from PlayerAccountEntity p
            where p.id <> :selfId
              and (
                   lower(p.username) like lower(concat('%', :q, '%'))
                or lower(p.displayName) like lower(concat('%', :q, '%'))
                or lower(p.playerTag) like lower(concat('%', :q, '%'))
              )
            order by p.displayName asc
            """)
    List<PlayerAccountEntity> searchPlayers(@Param("selfId") String selfId, @Param("q") String q, Pageable pageable);
}
