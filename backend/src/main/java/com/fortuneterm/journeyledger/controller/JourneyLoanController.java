package com.fortuneterm.journeyledger.controller;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import com.fortuneterm.journeyledger.service.JourneyLoanService;
import com.fortuneterm.journeyledger.service.JourneyLoanService.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/journeys/{journeyId}/loans")
@RequiredArgsConstructor
public class JourneyLoanController {
    private final JourneyLoanService loans;

    @GetMapping
    public LoanBook list(@PathVariable Long journeyId, Authentication auth) {
        return loans.list(journeyId, auth);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void create(@PathVariable Long journeyId, @Valid @RequestBody CreateLoan request, Authentication auth) {
        loans.create(journeyId, request, auth);
    }

    @PostMapping("/{loanId}/repayments")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void repay(@PathVariable Long journeyId, @PathVariable Long loanId,
                      @Valid @RequestBody Transfer transfer, Authentication auth) {
        loans.repay(journeyId, loanId, transfer, auth);
    }

    public record Decision(@NotNull Boolean accept) {}

    @PostMapping("/entries/{entryId}/decision")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void respond(@PathVariable Long journeyId, @PathVariable Long entryId,
                        @Valid @RequestBody Decision decision, Authentication auth) {
        loans.respond(journeyId, entryId, decision.accept(), auth);
    }
}
