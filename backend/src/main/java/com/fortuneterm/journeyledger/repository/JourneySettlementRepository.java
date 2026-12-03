package com.fortuneterm.journeyledger.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneySettlement;
import com.fortuneterm.journeyledger.enums.SettlementStatus;

public interface JourneySettlementRepository
        extends JpaRepository<JourneySettlement, Long> {

    List<JourneySettlement> findByJourney(Journey journey);

    List<JourneySettlement> findByJourneyOrderBySettledAtDesc(
            Journey journey
    );

    List<JourneySettlement> findByJourneyAndStatus(
            Journey journey,
            SettlementStatus status
    );

    Optional<JourneySettlement> findByIdAndJourney(
            Long id,
            Journey journey
    );
}
