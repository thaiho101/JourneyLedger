package com.fortuneterm.journeyledger.controller;

import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.fortuneterm.journeyledger.dto.JourneyParticipantResponse;
import com.fortuneterm.journeyledger.service.JourneyShareService;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/journeys/{journeyId}/participants")
@RequiredArgsConstructor
public class JourneyParticipantController {

    private final JourneyShareService journeyShareService;

    @GetMapping
    public ResponseEntity<List<JourneyParticipantResponse>>
            getJourneyParticipants(
                    @PathVariable Long journeyId,
                    Authentication authentication
            ) {
        return ResponseEntity.ok(
                journeyShareService.getJourneyParticipants(
                        journeyId,
                        authentication
                )
        );
    }
}