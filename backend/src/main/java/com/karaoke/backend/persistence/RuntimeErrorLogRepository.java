package com.karaoke.backend.persistence;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.Optional;

public interface RuntimeErrorLogRepository extends JpaRepository<RuntimeErrorLogEntity, Long> {

    Optional<RuntimeErrorLogEntity> findFirstByFingerprintAndStatusOrderByLastSeenAtDesc(
            String fingerprint, String status);

    long countByStatus(String status);

    long countByStatusAndSource(String status, String source);

    long countByStatusAndSourceStartingWith(String status, String sourcePrefix);

    long countByLastSeenAtAfter(OffsetDateTime since);

    @Query("""
            select e from RuntimeErrorLogEntity e
            where (:status is null or e.status = :status)
              and (:sourcePrefix is null or e.source like concat(cast(:sourcePrefix as string), '%'))
              and (:q is null
                   or lower(coalesce(e.message, '')) like lower(concat('%', cast(:q as string), '%'))
                   or lower(coalesce(e.path, '')) like lower(concat('%', cast(:q as string), '%'))
                   or lower(coalesce(e.errorType, '')) like lower(concat('%', cast(:q as string), '%'))
                   or lower(coalesce(e.errorId, '')) like lower(concat('%', cast(:q as string), '%'))
                   or lower(coalesce(e.userLabel, '')) like lower(concat('%', cast(:q as string), '%')))
            order by e.lastSeenAt desc, e.id desc
            """)
    Page<RuntimeErrorLogEntity> search(
            @Param("status") String status,
            @Param("sourcePrefix") String sourcePrefix,
            @Param("q") String q,
            Pageable pageable);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            update RuntimeErrorLogEntity e
               set e.status = 'RESOLVED',
                   e.resolvedBy = :resolvedBy,
                   e.resolvedAt = :now,
                   e.resolutionNote = :note
             where e.status = 'OPEN'
            """)
    int resolveAllOpen(
            @Param("resolvedBy") String resolvedBy,
            @Param("now") OffsetDateTime now,
            @Param("note") String note);
}
