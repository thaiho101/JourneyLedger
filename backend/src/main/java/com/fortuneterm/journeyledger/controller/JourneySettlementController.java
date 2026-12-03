package com.fortuneterm.journeyledger.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.fortuneterm.journeyledger.dto.CreateSettlementRequest;
import com.fortuneterm.journeyledger.dto.RejectSettlementRequest;
import com.fortuneterm.journeyledger.dto.SettlementResponse;
import com.fortuneterm.journeyledger.service.JourneySettlementService;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/journeys/{journeyId}/settlements")
@RequiredArgsConstructor
public class JourneySettlementController {

    private final JourneySettlementService settlementService;

    @PostMapping
    public ResponseEntity<SettlementResponse> createSettlement(
            @PathVariable Long journeyId,
            @Valid @RequestBody CreateSettlementRequest request,
            Authentication authentication
    ) {
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(settlementService.createSettlement(
                        journeyId,
                        request,
                        authentication
                ));
    }

    @GetMapping
    public ResponseEntity<List<SettlementResponse>> getSettlements(
            @PathVariable Long journeyId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(
                settlementService.getSettlements(
                        journeyId,
                        authentication
                )
        );
    }

    @PostMapping("/{settlementId}/confirm")
    public ResponseEntity<SettlementResponse> confirmSettlement(
            @PathVariable Long journeyId,
            @PathVariable Long settlementId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(
                settlementService.confirmSettlement(
                        journeyId,
                        settlementId,
                        authentication
                )
        );
    }

    @PostMapping("/{settlementId}/reject")
    public ResponseEntity<SettlementResponse> rejectSettlement(
            @PathVariable Long journeyId,
            @PathVariable Long settlementId,
            @Valid @RequestBody RejectSettlementRequest request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(
                settlementService.rejectSettlement(
                        journeyId,
                        settlementId,
                        request,
                        authentication
                )
        );
    }

    @PostMapping("/{settlementId}/cancel")
    public ResponseEntity<SettlementResponse> cancelSettlement(
            @PathVariable Long journeyId,
            @PathVariable Long settlementId,
            Authentication authentication
    ) {
        return ResponseEntity.ok(
                settlementService.cancelSettlement(
                        journeyId,
                        settlementId,
                        authentication
                )
        );
    }
}
