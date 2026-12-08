package com.karaoke.backend.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface FriendshipRepository extends JpaRepository<FriendshipEntity, Long> {

    Optional<FriendshipEntity> findByPairKey(String pairKey);

    @Query("select f from FriendshipEntity f where f.requesterId = :playerId or f.addresseeId = :playerId")
    List<FriendshipEntity> findAllInvolving(@Param("playerId") String playerId);

    @Query("select f from FriendshipEntity f where (f.requesterId = :playerId or f.addresseeId = :playerId) and f.status = :status")
    List<FriendshipEntity> findAllInvolvingWithStatus(@Param("playerId") String playerId, @Param("status") String status);
}
