package com.fortuneterm.journeyledger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.transaction.annotation.Transactional;

import com.fortuneterm.journeyledger.dto.CreateTransactionRequest;
import com.fortuneterm.journeyledger.dto.ShareJourneyRequest;
import com.fortuneterm.journeyledger.dto.TransactionSplitRequest;
import com.fortuneterm.journeyledger.dto.TransactionSplitResponse;
import com.fortuneterm.journeyledger.dto.UpdateJourneyPermissionRequest;
import com.fortuneterm.journeyledger.dto.UpdateTransactionRequest;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.TransactionHistory;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.JourneyPermission;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionCategory;
import com.fortuneterm.journeyledger.enums.TransactionType;
import com.fortuneterm.journeyledger.exception.InvalidCredentialsException;
import com.fortuneterm.journeyledger.repository.AppNotificationRepository;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;
import com.fortuneterm.journeyledger.service.JourneyBalanceService;
import com.fortuneterm.journeyledger.service.JourneyShareService;
import com.fortuneterm.journeyledger.service.TransactionService;

@SpringBootTest
@Transactional
class JourneyActivityTests {
    @Autowired private UserRepository users;
    @Autowired private JourneyRepository journeys;
    @Autowired private AppNotificationRepository notifications;
    @Autowired private JourneyShareService shares;
    @Autowired private TransactionService transactions;
    @Autowired private JourneyBalanceService balances;

    @Test
    void recordsDateOnlyChangesAndDeletionAndChecksCurrentAccess() {
        User owner = user("Owner");
        User reader = user("Reader");
        Journey journey = journey(owner);
        share(journey, owner, reader, JourneyPermission.READ);
        var ownerAuth = auth(owner);
        var readerAuth = auth(reader);

        LocalDateTime originalDate = LocalDateTime.of(2026, 1, 2, 12, 0);
        CreateTransactionRequest create = new CreateTransactionRequest();
        create.setAmount(BigDecimal.TEN);
        create.setCurrency(Currency.USD);
        create.setDescription("Lunch");
        create.setCategory(TransactionCategory.FOOD);
        create.setType(TransactionType.EXPENSE);
        create.setTransactionDate(originalDate);
        Long id = transactions.createTransaction(journey.getId(), create, ownerAuth).getId();

        UpdateTransactionRequest update = new UpdateTransactionRequest();
        update.setAmount(create.getAmount());
        update.setCurrency(create.getCurrency());
        update.setDescription(create.getDescription());
        update.setCategory(create.getCategory());
        update.setType(create.getType());
        update.setTransactionDate(originalDate.plusDays(1));
        transactions.updateTransaction(journey.getId(), id, ownerAuth, update);
        transactions.updateTransaction(journey.getId(), id, ownerAuth, update);
        transactions.deleteTransaction(journey.getId(), id, ownerAuth);

        var history = transactions.getHistory(journey.getId(), id, readerAuth).entries();
        assertThat(history).extracting(TransactionHistory::getAction)
                .containsExactly(TransactionHistory.Action.DELETED, TransactionHistory.Action.UPDATED,
                        TransactionHistory.Action.CREATED);
        assertThat(history.get(0).getActorName()).isEqualTo("Owner Test");
        assertThat(history.get(1).getPreviousValues()).containsEntry("Date", originalDate.toString());
        assertThat(history.get(1).getCurrentValues()).containsEntry("Date", originalDate.plusDays(1).toString());
        assertThat(notifications.findByRecipientIdOrderByIdDesc(reader.getId()))
                .filteredOn(event -> "TRANSACTION_UPDATED".equals(event.getKind())).hasSize(1);

        shares.removeShare(journey.getId(), reader.getId(), ownerAuth);
        assertThrows(InvalidCredentialsException.class,
                () -> transactions.getHistory(journey.getId(), id, readerAuth));
    }

    @Test
    void sharesNotifyTheRightPeopleAndSuggestionsArePrivateAndLiteral() {
        User owner = user("Owner");
        User reader = user("Reader");
        User editor = user("Editor");
        Journey first = journey(owner);
        share(first, owner, reader, JourneyPermission.READ);
        share(first, owner, editor, JourneyPermission.EDIT);

        UpdateJourneyPermissionRequest grant = new UpdateJourneyPermissionRequest();
        grant.setPermission(JourneyPermission.EDIT);
        shares.updatePermission(first.getId(), reader.getId(), grant, auth(owner));
        shares.updatePermission(first.getId(), reader.getId(), grant, auth(owner));
        var events = notifications.findByRecipientIdOrderByIdDesc(reader.getId());
        assertThat(events).extracting(event -> event.getKind())
                .containsExactly("SHARE_EDIT_GRANTED", "SHARE_MEMBER_ADDED", "SHARE");
        assertThat(events.get(2).getMessage()).contains("view-only");
        assertThat(notifications.findByRecipientIdOrderByIdDesc(editor.getId()).get(0).getMessage())
                .contains("can view and edit");

        Journey next = journey(owner);
        assertThat(shares.getShareSuggestions(next.getId(), "", auth(owner))).hasSize(2);
        assertThat(shares.getShareSuggestions(next.getId(), "Reader", auth(owner))).hasSize(1);
        assertThat(shares.getShareSuggestions(next.getId(), "' OR 1=1 --", auth(owner))).isEmpty();
        assertThat(shares.getShareSuggestions(first.getId(), "", auth(owner))).isEmpty();
        assertThat(shares.getShareSuggestions(journey(editor).getId(), "", auth(editor))).isEmpty();
        assertThrows(InvalidCredentialsException.class,
                () -> shares.getShareSuggestions(next.getId(), "", auth(reader)));
    }

    @Test
    void recordsSplitPaymentsAndRemovesDebtWhenEveryonePaidTheirShare() {
        User owner = user("Owner");
        User guest = user("Guest");
        Journey journey = journey(owner);
        share(journey, owner, guest, JourneyPermission.READ);

        TransactionSplitRequest ownerPayment = new TransactionSplitRequest();
        ownerPayment.setUserId(owner.getId());
        ownerPayment.setPaidAmount(new BigDecimal("100001"));
        TransactionSplitRequest guestPayment = new TransactionSplitRequest();
        guestPayment.setUserId(guest.getId());
        guestPayment.setPaidAmount(BigDecimal.ZERO);

        CreateTransactionRequest create = new CreateTransactionRequest();
        create.setAmount(new BigDecimal("100001"));
        create.setCurrency(Currency.VND);
        create.setDescription("Nước mía");
        create.setCategory(TransactionCategory.FOOD);
        create.setType(TransactionType.EXPENSE);
        create.setTransactionDate(LocalDateTime.of(2026, 1, 2, 12, 0));
        create.setSplitType(SplitType.EQUAL);
        create.setSplits(List.of(ownerPayment, guestPayment));
        var result = transactions.createTransaction(journey.getId(), create, auth(owner));

        var saved = transactions.getTransactionById(journey.getId(), result.getId(), auth(guest));
        assertThat(saved.getSplits()).extracting(TransactionSplitResponse::getPaidAmount)
                .usingComparatorForType(BigDecimal::compareTo, BigDecimal.class)
                .containsExactlyInAnyOrder(new BigDecimal("100001"), BigDecimal.ZERO);
        assertThat(balances.getJourneyBalance(journey.getId(), auth(guest)).getDebts())
                .singleElement().satisfies(debt -> {
                    assertThat(debt.getFromUserId()).isEqualTo(guest.getId());
                    assertThat(debt.getToUserId()).isEqualTo(owner.getId());
                    assertThat(debt.getAmount()).isEqualByComparingTo("50000");
                });

        ownerPayment.setPaidAmount(null);
        guestPayment.setPaidAmount(null);
        UpdateTransactionRequest update = new UpdateTransactionRequest();
        update.setAmount(create.getAmount());
        update.setCurrency(create.getCurrency());
        update.setDescription(create.getDescription());
        update.setCategory(create.getCategory());
        update.setType(create.getType());
        update.setTransactionDate(create.getTransactionDate());
        update.setSplitType(SplitType.SELF_PAID);
        update.setSplits(List.of(ownerPayment, guestPayment));
        var updated = transactions.updateTransaction(journey.getId(), result.getId(), auth(owner), update);

        assertThat(updated.getSplitType()).isEqualTo(SplitType.SELF_PAID);
        assertThat(updated.getSplits()).hasSize(2);
        assertThat(balances.getJourneyBalance(journey.getId(), auth(guest)).getDebts()).isEmpty();
    }

    private User user(String name) {
        User user = new User();
        user.setFirstName(name);
        user.setLastName("Test");
        user.setEmail(UUID.randomUUID() + "@example.com");
        user.setPreferredCurrency(Currency.USD);
        user.setDateInitialized(LocalDateTime.now());
        user.setPassword("test-only");
        return users.save(user);
    }

    private Journey journey(User owner) {
        Journey journey = new Journey();
        journey.setUser(owner);
        journey.setJourneyName("Test journey");
        journey.setOriginCountry("USA");
        journey.setDestinationCountry("Vietnam");
        journey.setFromDate(LocalDate.of(2026, 1, 1));
        journey.setToDate(LocalDate.of(2026, 1, 10));
        journey.setDefaultCurrency(Currency.USD);
        return journeys.save(journey);
    }

    private void share(Journey journey, User owner, User recipient, JourneyPermission permission) {
        ShareJourneyRequest request = new ShareJourneyRequest();
        request.setEmail(recipient.getEmail());
        request.setPermission(permission);
        shares.shareJourney(journey.getId(), request, auth(owner));
    }

    private UsernamePasswordAuthenticationToken auth(User user) {
        return new UsernamePasswordAuthenticationToken(user.getEmail(), null);
    }
}
