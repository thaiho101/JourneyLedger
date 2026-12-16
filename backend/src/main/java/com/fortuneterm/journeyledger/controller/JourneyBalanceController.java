package com.fortuneterm.journeyledger.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.fortuneterm.journeyledger.dto.JourneyBalanceDetailResponse;
import com.fortuneterm.journeyledger.dto.JourneyBalanceResponse;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.service.JourneyBalanceService;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/journeys/{journeyId}/balance")
@RequiredArgsConstructor
public class JourneyBalanceController {

    private final JourneyBalanceService journeyBalanceService;

    @GetMapping
    public ResponseEntity<JourneyBalanceResponse> getJourneyBalance(
            @PathVariable Long journeyId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(
                journeyBalanceService.getJourneyBalance(
                        journeyId,
                        authentication
                )
        );
    }

    @GetMapping("/details")
    public ResponseEntity<JourneyBalanceDetailResponse> getJourneyBalanceDetails(
            @PathVariable Long journeyId,
            @RequestParam Long fromUserId,
            @RequestParam Long toUserId,
            @RequestParam Currency currency,
            @RequestParam(defaultValue = "false") boolean direct,
            Authentication authentication
    ) {
        return ResponseEntity.ok(
                journeyBalanceService.getJourneyBalanceDetails(
                        journeyId,
                        fromUserId,
                        toUserId,
                        currency,
                        authentication,
                        direct
                )
        );
    }
}
