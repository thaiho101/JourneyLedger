package com.fortuneterm.journeyledger.repository;

import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.User;


import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface JourneyRepository extends JpaRepository<Journey, Long> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select j from Journey j where j.id = :id")
    Optional<Journey> lockById(@org.springframework.data.repository.query.Param("id") Long id);

    List<Journey> findByUser(User user);

    Optional<Journey> findById(Long id);
}
