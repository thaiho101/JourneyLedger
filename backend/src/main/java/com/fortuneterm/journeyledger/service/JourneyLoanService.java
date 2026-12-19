package com.fortuneterm.journeyledger.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.fortuneterm.journeyledger.entity.AppNotification;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneyLoanEntry;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SettlementStatus;
import com.fortuneterm.journeyledger.repository.AppNotificationRepository;
import com.fortuneterm.journeyledger.repository.JourneyLoanRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class JourneyLoanService {
    private final JourneyLoanRepository entries;
    private final AppNotificationRepository notifications;
    private final UserRepository users;
    private final JourneyShareService sharing;
    private final EntityManager entityManager;

    public record Transfer(
        @NotNull @DecimalMin("0.01") @Digits(integer = 13, fraction = 2) BigDecimal amount,
        @NotNull @PastOrPresent Instant transferredAt,
        @Size(max = 500) String note,
        @NotNull UUID requestId
    ) {}

    public record CreateLoan(@NotNull Long otherUserId, @NotNull Boolean lending,
                             @NotNull Currency currency, @NotNull @jakarta.validation.Valid Transfer transfer) {}

    public record Person(Long id, String name) {
        static Person of(User user) {
            return user == null ? null : new Person(user.getId(), user.getFirstName() + " " + user.getLastName());
        }
    }

    public record Entry(Long id, BigDecimal amount, SettlementStatus status, String note,
                        Instant transferredAt, Person createdBy, Instant createdAt,
                        Person respondedBy, Instant respondedAt) {
        static Entry of(JourneyLoanEntry value) {
            return new Entry(value.getId(), value.getAmount(), value.getStatus(), value.getNote(),
                value.getTransferredAt(), Person.of(value.getCreatedBy()), value.getCreatedAt(),
                Person.of(value.getRespondedBy()), value.getRespondedAt());
        }
    }

    public record Loan(Person lender, Person borrower, Currency currency, Entry principal,
                       BigDecimal repaid, BigDecimal remaining, List<Entry> repayments) {}
    public record LoanBook(Long viewerId, List<Currency> currencies, List<Loan> loans) {}

    @Transactional(readOnly = true)
    public LoanBook list(Long journeyId, Authentication auth) {
        User actor = actor(auth);
        journey(journeyId, actor, LockModeType.NONE);
        List<JourneyLoanEntry> visible = entries.findVisible(journeyId, actor.getId());
        Map<Long, List<JourneyLoanEntry>> repayments = new HashMap<>();
        for (JourneyLoanEntry entry : visible) {
            if (entry.getLoan() != null) {
                repayments.computeIfAbsent(entry.getLoan().getId(), key -> new ArrayList<>()).add(entry);
            }
        }
        return new LoanBook(actor.getId(), List.of(Currency.values()), visible.stream().filter(entry -> entry.getLoan() == null)
            .map(entry -> {
                List<JourneyLoanEntry> history = repayments.getOrDefault(entry.getId(), List.of());
                BigDecimal repaid = sumConfirmed(history);
                BigDecimal remaining = confirmed(entry) ? entry.getAmount().subtract(repaid) : null;
                List<Entry> timeline = new ArrayList<>(history.stream().map(Entry::of).toList());
                Collections.reverse(timeline);
                return new Loan(Person.of(entry.getLender()), Person.of(entry.getBorrower()), entry.getCurrency(),
                    Entry.of(entry), repaid, remaining, timeline);
            }).toList());
    }

    // All writes lock the owning journey. Read committed makes repayment checks
    // observe writes committed by the previous holder of that lock.
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void create(Long journeyId, CreateLoan request, Authentication auth) {
        User actor = actor(auth);
        Journey journey = journey(journeyId, actor, LockModeType.PESSIMISTIC_WRITE);
        if (actor.getId().equals(request.otherUserId())) {
            throw failure(HttpStatus.BAD_REQUEST, "Select another participant.");
        }
        User other = users.findById(request.otherUserId())
            .orElseThrow(() -> failure(HttpStatus.NOT_FOUND, "Participant not found."));
        sharing.validateReadAccess(journey, other);
        save(journey, null, request.lending() ? actor : other, request.lending() ? other : actor,
            request.currency(), request.transfer(), actor);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void repay(Long journeyId, Long loanId, Transfer transfer, Authentication auth) {
        User actor = actor(auth);
        Journey journey = journey(journeyId, actor, LockModeType.PESSIMISTIC_WRITE);
        JourneyLoanEntry loan = visibleEntry(journeyId, loanId, actor);
        if (loan.getLoan() != null || !confirmed(loan)) {
            throw failure(HttpStatus.CONFLICT, "The loan must be confirmed before recording repayment.");
        }
        save(journey, loan, loan.getLender(), loan.getBorrower(), loan.getCurrency(), transfer, actor);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void respond(Long journeyId, Long entryId, boolean accept, Authentication auth) {
        User actor = actor(auth);
        journey(journeyId, actor, LockModeType.PESSIMISTIC_WRITE);
        JourneyLoanEntry entry = visibleEntry(journeyId, entryId, actor);
        if (entry.getCreatedBy().getId().equals(actor.getId())) {
            throw failure(HttpStatus.FORBIDDEN, "Only the other participant can respond.");
        }
        SettlementStatus result = accept ? SettlementStatus.CONFIRMED : SettlementStatus.REJECTED;
        if (entry.getStatus() == result) return;
        if (entry.getStatus() != SettlementStatus.PENDING) {
            throw failure(HttpStatus.CONFLICT, "This request has already been answered.");
        }
        if (accept && entry.getLoan() != null) {
            verifyRemaining(entry.getLoan(), entry.getAmount());
        }
        entry.setStatus(result);
        entry.setRespondedBy(actor);
        entry.setRespondedAt(Instant.now());
        notifyParticipant(entry, entry.getCreatedBy());
    }

    private void save(Journey journey, JourneyLoanEntry loan, User lender, User borrower,
                      Currency currency, Transfer transfer, User actor) {
        String requestId = transfer.requestId().toString();
        var prior = entries.findByRequestId(requestId);
        if (prior.isPresent()) {
            JourneyLoanEntry entry = prior.get();
            if (entry.getCreatedBy().getId().equals(actor.getId()) && entry.getJourney().getId().equals(journey.getId())
                && Objects.equals(entry.getLoan() == null ? null : entry.getLoan().getId(), loan == null ? null : loan.getId())
                && entry.getLender().getId().equals(lender.getId()) && entry.getBorrower().getId().equals(borrower.getId())
                && entry.getCurrency() == currency && entry.getAmount().compareTo(transfer.amount()) == 0
                && entry.getTransferredAt().equals(transfer.transferredAt().truncatedTo(java.time.temporal.ChronoUnit.SECONDS))
                && Objects.equals(entry.getNote(), transfer.note())) return;
            throw failure(HttpStatus.CONFLICT, "This request identifier has already been used.");
        }
        if (loan != null) {
            verifyRemaining(loan, transfer.amount());
        }
        JourneyLoanEntry entry = new JourneyLoanEntry();
        entry.setJourney(journey);
        entry.setLoan(loan);
        entry.setLender(lender);
        entry.setBorrower(borrower);
        entry.setCurrency(currency);
        entry.setCreatedBy(actor);
        entry.setAmount(transfer.amount());
        entry.setTransferredAt(transfer.transferredAt().truncatedTo(java.time.temporal.ChronoUnit.SECONDS));
        entry.setNote(transfer.note());
        entry.setCreatedAt(Instant.now());
        entry.setRequestId(requestId);
        entries.save(entry);
        notifyParticipant(entry, actor.getId().equals(lender.getId()) ? borrower : lender);
    }

    private void notifyParticipant(JourneyLoanEntry entry, User recipient) {
        AppNotification event = new AppNotification();
        event.setKind("LOAN_" + entry.getStatus().name());
        event.setSourceId(entry.getId());
        event.setJourneyId(entry.getJourney().getId());
        event.setRecipientId(recipient.getId());
        notifications.save(event);
    }

    private void verifyRemaining(JourneyLoanEntry loan, BigDecimal amount) {
        BigDecimal repaid = sumConfirmed(entries.findByLoanIdOrderByIdAsc(loan.getId()));
        if (amount.compareTo(loan.getAmount().subtract(repaid)) > 0) {
            throw failure(HttpStatus.CONFLICT, "Repayment exceeds the remaining confirmed balance.");
        }
    }

    private static boolean confirmed(JourneyLoanEntry entry) {
        return entry.getStatus() == SettlementStatus.CONFIRMED;
    }

    private static BigDecimal sumConfirmed(List<JourneyLoanEntry> history) {
        return history.stream().filter(JourneyLoanService::confirmed).map(JourneyLoanEntry::getAmount)
            .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private JourneyLoanEntry visibleEntry(Long journeyId, Long entryId, User actor) {
        return entries.findById(entryId)
            .filter(entry -> entry.getJourney().getId().equals(journeyId)
                && (entry.getLender().getId().equals(actor.getId()) || entry.getBorrower().getId().equals(actor.getId())))
            .orElseThrow(() -> failure(HttpStatus.NOT_FOUND, "Loan entry not found."));
    }

    private User actor(Authentication authentication) {
        return users.findByEmail(authentication.getName())
            .orElseThrow(() -> failure(HttpStatus.UNAUTHORIZED, "User not found."));
    }

    private Journey journey(Long id, User actor, LockModeType lock) {
        Journey journey = entityManager.find(Journey.class, id, lock);
        if (journey == null) throw failure(HttpStatus.NOT_FOUND, "Journey not found.");
        sharing.validateReadAccess(journey, actor);
        return journey;
    }

    private static ResponseStatusException failure(HttpStatus status, String reason) {
        return new ResponseStatusException(status, reason);
    }
}
