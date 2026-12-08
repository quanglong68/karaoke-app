package com.karaoke.backend.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;

public interface PlayerSessionRepository extends JpaRepository<PlayerSessionEntity, String> {

    @Modifying
    @Query("delete from PlayerSessionEntity s where s.player.id = :playerId")
    void deleteAllByPlayerId(@Param("playerId") String playerId);

    @Modifying
    @Query("delete from PlayerSessionEntity s where s.expiresAt < :now")
    int deleteExpired(@Param("now") OffsetDateTime now);
}
