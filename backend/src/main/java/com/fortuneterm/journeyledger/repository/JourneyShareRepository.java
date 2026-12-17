package com.fortuneterm.journeyledger.repository;

import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneyShare;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.JourneyPermission;

public interface JourneyShareRepository extends JpaRepository<JourneyShare, Long> {
    List<JourneyShare> findByJourney(Journey journey);

    List<JourneyShare> findByUser(User user);

    Optional<JourneyShare> findByJourneyAndUser(Journey journey, User user);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<JourneyShare> findLockedByJourneyAndUser(Journey journey, User user);

    boolean existsByJourneyAndUser(Journey journey, User user);

    boolean existsByJourneyAndUserId(Journey journey, Long userId);

    boolean existsByJourneyAndUserAndPermission(Journey journey, User user, JourneyPermission permission);

    void deleteByJourneyAndUser(Journey journey, User user);

    boolean existsByJourney(Journey journey);

    long countByJourney(Journey journey);
}
