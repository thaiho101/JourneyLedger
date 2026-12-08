package com.fortuneterm.journeyledger.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.fortuneterm.journeyledger.entity.AppNotification;

public interface AppNotificationRepository extends JpaRepository<AppNotification, Long> {
    List<AppNotification> findByRecipientIdOrderByIdDesc(Long recipientId);
    Optional<AppNotification> findByIdAndRecipientId(Long id, Long recipientId);
    @Modifying
    @Query("update AppNotification n set n.seen = true where n.recipientId = :recipient and n.id in :ids and n.seen = false")
    void markSeen(@Param("recipient") Long recipient, @Param("ids") List<Long> ids);

    @Modifying
    @Query("update AppNotification n set n.opened = true where n.recipientId = :recipient and n.id = :id")
    void markRead(@Param("recipient") Long recipient, @Param("id") Long id);
}
