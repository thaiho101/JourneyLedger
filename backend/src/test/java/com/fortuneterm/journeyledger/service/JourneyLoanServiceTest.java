package com.fortuneterm.journeyledger.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneyLoanEntry;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SettlementStatus;
import com.fortuneterm.journeyledger.repository.JourneyLoanRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;

@ExtendWith(MockitoExtension.class)
class JourneyLoanServiceTest {
    @Mock private JourneyLoanRepository entries;
    @Mock private com.fortuneterm.journeyledger.repository.AppNotificationRepository notifications;
    @Mock private UserRepository users;
    @Mock private JourneyShareService sharing;
    @Mock private EntityManager entityManager;
    @Mock private Authentication authentication;
    @InjectMocks private JourneyLoanService service;

    private final Journey journey = new Journey();
    private final User lender = user(1L);
    private final User borrower = user(2L);

    @BeforeEach
    void setup() {
        journey.setId(10L);
    }

    @Test
    void reportExcludesPendingRepaymentsFromRemainingBalance() {
        as(lender, LockModeType.NONE);
        JourneyLoanEntry principal = entry(11L, null, "5000000.00", SettlementStatus.CONFIRMED);
        JourneyLoanEntry repaid = entry(12L, principal, "3000000.00", SettlementStatus.CONFIRMED);
        JourneyLoanEntry pending = entry(13L, principal, "1000000.00", SettlementStatus.PENDING);
        when(entries.findVisible(10L, lender.getId())).thenReturn(List.of(pending, repaid, principal));

        var loan = service.list(10L, authentication).loans().get(0);

        assertEquals(new BigDecimal("2000000.00"), loan.remaining());
        assertEquals(new BigDecimal("3000000.00"), loan.repaid());
        assertEquals(List.of(12L, 13L), loan.repayments().stream().map(JourneyLoanService.Entry::id).toList());
    }

    @Test
    void participantCannotConfirmTheirOwnRequest() {
        as(borrower, LockModeType.PESSIMISTIC_WRITE);
        JourneyLoanEntry principal = entry(11L, null, "5000000.00", SettlementStatus.PENDING);
        when(entries.findById(11L)).thenReturn(Optional.of(principal));

        var failure = assertThrows(ResponseStatusException.class, () -> service.respond(10L, 11L, true, authentication));

        assertEquals(HttpStatus.FORBIDDEN, failure.getStatusCode());
        assertNull(principal.getRespondedAt());
    }

    @Test
    void anotherJourneyParticipantCannotRespondToPrivateLoan() {
        as(user(3L), LockModeType.PESSIMISTIC_WRITE);
        when(entries.findById(11L)).thenReturn(Optional.of(entry(11L, null, "5000000.00", SettlementStatus.PENDING)));

        var failure = assertThrows(ResponseStatusException.class, () -> service.respond(10L, 11L, true, authentication));

        assertEquals(HttpStatus.NOT_FOUND, failure.getStatusCode());
    }

    @Test
    void confirmationChecksWhatIsStillOwedAfterOtherRepayments() {
        as(lender, LockModeType.PESSIMISTIC_WRITE);
        JourneyLoanEntry principal = entry(11L, null, "5000000.00", SettlementStatus.CONFIRMED);
        JourneyLoanEntry repaid = entry(12L, principal, "3000000.00", SettlementStatus.CONFIRMED);
        JourneyLoanEntry pending = entry(13L, principal, "3000000.00", SettlementStatus.PENDING);
        when(entries.findById(13L)).thenReturn(Optional.of(pending));
        when(entries.findByLoanIdOrderByIdAsc(11L)).thenReturn(List.of(repaid, pending));

        var failure = assertThrows(ResponseStatusException.class, () -> service.respond(10L, 13L, true, authentication));

        assertEquals(HttpStatus.CONFLICT, failure.getStatusCode());
        assertEquals(SettlementStatus.PENDING, pending.getStatus());
    }

    @Test
    void repeatedConfirmationKeepsOriginalTimestamp() {
        as(lender, LockModeType.PESSIMISTIC_WRITE);
        JourneyLoanEntry principal = entry(11L, null, "5000000.00", SettlementStatus.PENDING);
        when(entries.findById(11L)).thenReturn(Optional.of(principal));

        service.respond(10L, 11L, true, authentication);
        Instant firstConfirmation = principal.getRespondedAt();
        service.respond(10L, 11L, true, authentication);

        assertNotNull(firstConfirmation);
        assertEquals(firstConfirmation, principal.getRespondedAt());
        assertEquals(lender, principal.getRespondedBy());
        org.mockito.Mockito.verify(notifications).save(org.mockito.ArgumentMatchers.argThat(event ->
            event.getRecipientId().equals(borrower.getId()) && event.getSourceId().equals(principal.getId())
                && event.getKind().equals("LOAN_CONFIRMED")));
    }

    private void as(User actor, LockModeType lock) {
        when(authentication.getName()).thenReturn("actor");
        when(users.findByEmail("actor")).thenReturn(Optional.of(actor));
        when(entityManager.find(Journey.class, journey.getId(), lock)).thenReturn(journey);
    }

    private JourneyLoanEntry entry(Long id, JourneyLoanEntry principal, String amount, SettlementStatus status) {
        JourneyLoanEntry entry = new JourneyLoanEntry();
        entry.setId(id);
        entry.setJourney(journey);
        entry.setLoan(principal);
        entry.setBorrower(borrower);
        entry.setLender(lender);
        entry.setCreatedBy(borrower);
        entry.setCurrency(Currency.VND);
        entry.setAmount(new BigDecimal(amount));
        entry.setStatus(status);
        return entry;
    }

    private static User user(Long id) {
        User user = new User();
        user.setId(id);
        user.setFirstName("User");
        user.setLastName(id.toString());
        return user;
    }
}
