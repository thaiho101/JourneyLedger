package com.fortuneterm.journeyledger.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneySettlement;

import java.util.Optional;

public interface JourneySettlementRepository
        extends JpaRepository<JourneySettlement, Long> {

    List<JourneySettlement> findByJourney(Journey journey);

    List<JourneySettlement> findByJourneyOrderBySettledAtDesc(Journey journey);

    Optional<JourneySettlement> findByIdAndJourney(
        Long id,
        Journey journey
    );
}