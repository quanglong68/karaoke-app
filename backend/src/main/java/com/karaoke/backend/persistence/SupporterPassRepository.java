package com.karaoke.backend.persistence;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

public interface SupporterPassRepository extends JpaRepository<SupporterPassEntity, String> {

    Optional<SupporterPassEntity> findByPassCodeIgnoreCaseAndExpiresAtAfter(String passCode, OffsetDateTime now);

    List<SupporterPassEntity> findByOrderByCreatedAtDesc(Pageable pageable);

    List<SupporterPassEntity> findTop200ByOrderByCreatedAtDesc();
}
