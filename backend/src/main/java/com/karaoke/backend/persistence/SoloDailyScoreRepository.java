package com.karaoke.backend.persistence;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;

public interface SoloDailyScoreRepository extends JpaRepository<SoloDailyScoreEntity, Long> {

    List<SoloDailyScoreEntity> findByChallengeDateOrderByTotalScoreDescCreatedAtAsc(
            LocalDate challengeDate,
            Pageable pageable
    );

    long countByChallengeDateAndTotalScoreGreaterThan(LocalDate challengeDate, double totalScore);

    long countByChallengeDate(LocalDate challengeDate);
}
