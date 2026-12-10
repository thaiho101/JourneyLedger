package com.fortuneterm.journeyledger.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.fortuneterm.journeyledger.entity.AppNotification;

public interface AppNotificationRepository extends JpaRepository<AppNotification, Long> {
    List<AppNotification> findByRecipientIdOrderByIdDesc(Long recipientId);
    Optional<AppNotification> findByIdAndRecipientId(Long id, Long recipientId);
    Optional<AppNotification> findFirstByRecipientIdAndJourneyIdAndTransactionIdAndKindOrderByIdDesc(
            Long recipientId, Long journeyId, Long transactionId, String kind);

    @Query("""
            select u.id as id, u.email as email, u.firstName as firstName, u.lastName as lastName from AppNotification n, User u
            where n.kind = 'SHARE'
              and (n.actorId = :ownerId or (n.actorId is null and exists (
                    select j.id from Journey j where j.id = n.journeyId and j.user.id = :ownerId)))
              and n.recipientId = u.id
              and not exists (select s.id from JourneyShare s
                              where s.journey.id = :journeyId and s.user.id = u.id)
              and (:term = '' or locate(:term, lower(u.email)) > 0
                   or locate(:term, lower(concat(concat(u.firstName, ' '), u.lastName))) > 0)
            group by u.id, u.email, u.firstName, u.lastName
            order by max(n.id) desc
            """)
    List<ShareContact> findShareSuggestions(Long ownerId, Long journeyId, String term, Pageable pageable);

    interface ShareContact {
        Long getId();
        String getEmail();
        String getFirstName();
        String getLastName();
    }

    @Modifying
    @Query("update AppNotification n set n.seen = true where n.recipientId = :recipient and n.id in :ids and n.seen = false")
    void markSeen(@Param("recipient") Long recipient, @Param("ids") List<Long> ids);

    @Modifying
    @Query("update AppNotification n set n.opened = true where n.recipientId = :recipient and n.id = :id")
    void markRead(@Param("recipient") Long recipient, @Param("id") Long id);
}
