package com.fortuneterm.journeyledger.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.time.LocalDateTime;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.core.Authentication;

import com.fortuneterm.journeyledger.dto.DebtResponse;
import com.fortuneterm.journeyledger.dto.JourneyBalanceResponse;
import com.fortuneterm.journeyledger.dto.JourneyBalanceDetailResponse;
import com.fortuneterm.journeyledger.dto.JourneyCardBalanceSummaryResponse;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneySettlement;
import com.fortuneterm.journeyledger.entity.Transaction;
import com.fortuneterm.journeyledger.entity.TransactionSplit;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SettlementStatus;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionType;
import com.fortuneterm.journeyledger.enums.TransactionCategory;
import com.fortuneterm.journeyledger.exception.InvalidCredentialsException;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.JourneySettlementRepository;
import com.fortuneterm.journeyledger.repository.TransactionRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class JourneyBalanceServiceTest {

    @Mock private JourneyRepository journeyRepository;
    @Mock private TransactionRepository transactionRepository;
    @Mock private UserRepository userRepository;
    @Mock private JourneyShareService journeyShareService;
    @Mock private JourneySettlementRepository journeySettlementRepository;
    @Mock private Authentication authentication;

    @InjectMocks
    private JourneyBalanceService journeyBalanceService;

    private Journey journey;
    private User owner;
    private User user2;
    private User user3;

    @BeforeEach
    void setUp() {
        owner = createUser(1L, "Nam", "Ho", "nam@example.com");
        user2 = createUser(2L, "Friend", "Two", "two@example.com");
        user3 = createUser(3L, "Friend", "Three", "three@example.com");

        journey = new Journey();
        journey.setId(10L);
        journey.setJourneyName("Vietnam Trip");
        journey.setUser(owner);

        lenient().when(authentication.getName()).thenReturn(owner.getEmail());
        lenient().when(userRepository.findByEmail(owner.getEmail()))
                .thenReturn(Optional.of(owner));
        lenient().when(journeyRepository.findById(10L))
                .thenReturn(Optional.of(journey));
    }

    @Test
    void getJourneyBalance_shouldCalculateEqualSplitDebt() {
        Transaction transaction = createTransaction(
                owner, "60.00", TransactionType.EXPENSE, SplitType.EQUAL
        );
        addSplit(transaction, owner, "20.00");
        addSplit(transaction, user2, "20.00");
        addSplit(transaction, user3, "20.00");

        prepareData(List.of(transaction), List.of());

        JourneyBalanceResponse response = journeyBalanceService
                .getJourneyBalance(10L, authentication);

        assertEquals(2, response.getDebts().size());
        assertDebt(response.getDebts().get(0), user2, owner, "20.00");
        assertDebt(response.getDebts().get(1), user3, owner, "20.00");
    }

    @Test
    void getJourneyBalance_shouldSimplifyDebtsAcrossTransactions() {
        Transaction first = createTransaction(
                owner, "60.00", TransactionType.EXPENSE, SplitType.EQUAL
        );
        addSplit(first, owner, "20.00");
        addSplit(first, user2, "20.00");
        addSplit(first, user3, "20.00");

        Transaction second = createTransaction(
                user2, "30.00", TransactionType.EXPENSE, SplitType.EXACT
        );
        addSplit(second, owner, "10.00");
        addSplit(second, user2, "10.00");
        addSplit(second, user3, "10.00");

        prepareData(List.of(first, second), List.of());

        JourneyBalanceResponse response = journeyBalanceService
                .getJourneyBalance(10L, authentication);

        assertEquals(1, response.getDebts().size());
        assertDebt(response.getDebts().get(0), user3, owner, "30.00");
    }

    @Test
    void getJourneyBalance_shouldIgnoreNonExpenseUnsplitAndTreatPaidByHost() {
        Transaction deposit = createTransaction(
                owner, "100.00", TransactionType.DEPOSIT, SplitType.EQUAL
        );
        addSplit(deposit, user2, "100.00");

        Transaction unsplit = createTransaction(
                owner, "50.00", TransactionType.EXPENSE, SplitType.NONE
        );

        Transaction treat = createTransaction(
                owner, "90.00", TransactionType.EXPENSE, SplitType.TREAT
        );

        prepareData(List.of(deposit, unsplit, treat), List.of());

        JourneyBalanceResponse response = journeyBalanceService
                .getJourneyBalance(10L, authentication);

        assertEquals(0, response.getDebts().size());
    }

    @Test
    void getJourneyBalance_shouldPayThePersonWhoAdvancedForTheHost() {
        Transaction treat = createTransaction(user2, "90.00", TransactionType.EXPENSE, SplitType.TREAT);
        addSplit(treat, owner, "90.00");
        prepareData(List.of(treat), List.of());

        List<DebtResponse> debts = journeyBalanceService.getJourneyBalance(10L, authentication).getDebts();

        assertEquals(1, debts.size());
        assertDebt(debts.get(0), owner, user2, "90.00");
    }

    @Test
    void getJourneyBalance_shouldOnlyCountTheShareAdvancedByAnotherMember() {
        Transaction expense = createTransaction(null, "90.00", TransactionType.EXPENSE, SplitType.EQUAL);
        addSplit(expense, owner, "30.00");
        addSplit(expense, user2, "30.00");
        addSplit(expense, user3, "30.00");
        expense.getSplits().get(0).setPaidAmount(new BigDecimal("30.00"));
        expense.getSplits().get(1).setPaidAmount(new BigDecimal("60.00"));
        expense.getSplits().get(2).setPaidAmount(BigDecimal.ZERO);
        prepareData(List.of(expense), List.of());

        List<DebtResponse> debts = journeyBalanceService.getJourneyBalance(10L, authentication).getDebts();

        assertEquals(1, debts.size());
        assertDebt(debts.get(0), user3, user2, "30.00");
    }

    @Test
    void getJourneyBalance_shouldReduceDebtAfterConfirmedPayment() {
        Transaction transaction = createTransaction(
                owner, "60.00", TransactionType.EXPENSE, SplitType.EQUAL
        );
        addSplit(transaction, owner, "30.00");
        addSplit(transaction, user2, "30.00");

        JourneySettlement settlement = createSettlement(
                user2, owner, "20.00", SettlementStatus.CONFIRMED
        );
        prepareData(List.of(transaction), List.of(settlement));

        JourneyBalanceResponse response = journeyBalanceService
                .getJourneyBalance(10L, authentication);

        assertEquals(1, response.getDebts().size());
        assertDebt(response.getDebts().get(0), user2, owner, "10.00");
    }

    @Test
    void getJourneyBalance_shouldNotReduceDebtForPendingRejectedOrCancelledPayments() {
        Transaction transaction = createTransaction(
                owner, "60.00", TransactionType.EXPENSE, SplitType.EQUAL
        );
        addSplit(transaction, owner, "30.00");
        addSplit(transaction, user2, "30.00");

        List<JourneySettlement> settlements = List.of(
                createSettlement(user2, owner, "5.00", SettlementStatus.PENDING),
                createSettlement(user2, owner, "5.00", SettlementStatus.REJECTED),
                createSettlement(user2, owner, "5.00", SettlementStatus.CANCELLED)
        );
        prepareData(List.of(transaction), settlements);

        JourneyBalanceResponse response = journeyBalanceService
                .getJourneyBalance(10L, authentication);

        assertEquals(1, response.getDebts().size());
        assertDebt(response.getDebts().get(0), user2, owner, "30.00");
    }

    @Test
    void getJourneyBalance_shouldTreatLegacyNullStatusAsConfirmed() {
        Transaction transaction = createTransaction(
                owner, "60.00", TransactionType.EXPENSE, SplitType.EQUAL
        );
        addSplit(transaction, owner, "30.00");
        addSplit(transaction, user2, "30.00");

        JourneySettlement legacy = createSettlement(user2, owner, "8.00", null);
        prepareData(List.of(transaction), List.of(legacy));

        JourneyBalanceResponse response = journeyBalanceService
                .getJourneyBalance(10L, authentication);

        assertDebt(response.getDebts().get(0), user2, owner, "22.00");
    }

    @Test
    void getJourneyBalanceDetails_shouldReturnRelatedExpensesAndConfirmedPayments() {
        Transaction transaction = createTransaction(
                owner, "60.00", TransactionType.EXPENSE, SplitType.EQUAL
        );
        transaction.setId(58L);
        transaction.setDescription("Haidilao Restaurant");
        transaction.setCategory(TransactionCategory.FOOD);
        transaction.setTransactionDate(LocalDateTime.of(2026, 12, 3, 18, 0));
        addSplit(transaction, owner, "30.00");
        addSplit(transaction, user2, "30.00");

        JourneySettlement confirmed = createSettlement(
                user2, owner, "5.00", SettlementStatus.CONFIRMED
        );
        confirmed.setId(5L);
        confirmed.setNote("Paid by cash");
        confirmed.setSettledAt(LocalDateTime.of(2026, 12, 3, 19, 0));
        confirmed.setRespondedAt(LocalDateTime.of(2026, 12, 3, 19, 5));

        JourneySettlement rejected = createSettlement(
                user2, owner, "4.00", SettlementStatus.REJECTED
        );
        rejected.setId(6L);
        rejected.setSettledAt(LocalDateTime.of(2026, 12, 3, 19, 10));

        prepareData(List.of(transaction), List.of(confirmed, rejected));

        JourneyBalanceDetailResponse response = journeyBalanceService
                .getJourneyBalanceDetails(
                        10L, user2.getId(), owner.getId(), Currency.USD, authentication
                );

        assertEquals(new BigDecimal("25.00"), response.getOutstandingAmount());
        assertEquals(1, response.getTransactions().size());
        assertEquals(58L, response.getTransactions().get(0).getTransactionId());
        assertEquals("Haidilao Restaurant", response.getTransactions().get(0).getDescription());
        assertEquals(1, response.getConfirmedPayments().size());
        assertEquals(5L, response.getConfirmedPayments().get(0).getPaymentId());
    }

    @Test
    void directBalanceDetailsIncludeOnlyActivityAppliedToTheSelectedPair() {
        Transaction selected = createTransaction(owner, "60.00", TransactionType.EXPENSE, SplitType.EXACT);
        selected.setId(71L);
        selected.setTransactionDate(LocalDateTime.of(2026, 12, 22, 18, 0));
        addSplit(selected, user2, "60.00");

        Transaction treatedMeal = createTransaction(user3, "30.00", TransactionType.EXPENSE, SplitType.TREAT);
        treatedMeal.setId(72L);
        treatedMeal.setTransactionDate(LocalDateTime.of(2026, 12, 22, 20, 0));
        addSplit(treatedMeal, user2, "30.00");

        JourneySettlement unrelated = createSettlement(user2, user3, "4.00", SettlementStatus.CONFIRMED);
        unrelated.setId(73L);
        JourneySettlement offset = createSettlement(user2, user3, "5.00", SettlementStatus.CONFIRMED);
        offset.setId(74L);
        offset.setDebtPath(List.of(user2.getId(), owner.getId(), user3.getId()));
        prepareData(List.of(selected, treatedMeal), List.of(unrelated, offset));

        var details = journeyBalanceService.getJourneyBalanceDetails(
                10L, user2.getId(), owner.getId(), Currency.USD, authentication, true);

        assertEquals(new BigDecimal("55.00"), details.getOutstandingAmount());
        assertEquals(List.of(71L), details.getTransactions().stream().map(item -> item.getTransactionId()).toList());
        assertEquals(List.of(74L), details.getConfirmedPayments().stream().map(item -> item.getPaymentId()).toList());

        var mealPair = journeyBalanceService.getJourneyBalanceDetails(
                10L, user2.getId(), user3.getId(), Currency.USD, authentication, true);

        assertEquals(new BigDecimal("26.00"), mealPair.getOutstandingAmount());
        assertEquals(List.of(72L), mealPair.getTransactions().stream().map(item -> item.getTransactionId()).toList());
        assertEquals(List.of(73L), mealPair.getConfirmedPayments().stream().map(item -> item.getPaymentId()).toList());
    }

    @Test
    void getJourneyCardSummary_shouldReturnPersonalBalanceAndPendingActionCount() {
        Transaction transaction = createTransaction(
                owner, "60.00", TransactionType.EXPENSE, SplitType.EQUAL
        );
        addSplit(transaction, owner, "30.00");
        addSplit(transaction, user2, "30.00");

        JourneySettlement pending = createSettlement(
                user2, owner, "5.00", SettlementStatus.PENDING
        );
        prepareData(List.of(transaction), List.of(pending));

        JourneyCardBalanceSummaryResponse ownerSummary = journeyBalanceService
                .getJourneyCardSummary(journey, owner);
        JourneyCardBalanceSummaryResponse debtorSummary = journeyBalanceService
                .getJourneyCardSummary(journey, user2);

        assertEquals(true, ownerSummary.isHasSplitActivity());
        assertEquals(1, ownerSummary.getAwaitingMyConfirmationCount());
        assertEquals(new BigDecimal("30.00"),
                ownerSummary.getBalances().get(0).getAmountReceivable());

        assertEquals(1, debtorSummary.getMyPendingPaymentCount());
        assertEquals(new BigDecimal("30.00"),
                debtorSummary.getBalances().get(0).getAmountOwed());
        assertEquals(new BigDecimal("5.00"),
                debtorSummary.getBalances().get(0).getPendingSentAmount());
    }

    @Test
    void getJourneyBalance_shouldRejectUserWithoutReadAccess() {
        doThrow(new InvalidCredentialsException("No access"))
                .when(journeyShareService)
                .validateReadAccess(journey, owner);

        assertThrows(
                InvalidCredentialsException.class,
                () -> journeyBalanceService.getJourneyBalance(10L, authentication)
        );

        verifyNoInteractions(transactionRepository);
        verifyNoInteractions(journeySettlementRepository);
    }

    private void prepareData(
            List<Transaction> transactions,
            List<JourneySettlement> settlements
    ) {
        when(transactionRepository.findByJourney(journey))
                .thenReturn(transactions);
        when(journeySettlementRepository.findByJourney(journey))
                .thenReturn(settlements);
    }

    private Transaction createTransaction(
            User payer,
            String amount,
            TransactionType type,
            SplitType splitType
    ) {
        Transaction transaction = new Transaction();
        transaction.setJourney(journey);
        transaction.setPaidBy(payer);
        transaction.setAmount(new BigDecimal(amount));
        transaction.setCurrency(Currency.USD);
        transaction.setType(type);
        transaction.setSplitType(splitType);
        transaction.setSplits(new ArrayList<>());
        return transaction;
    }

    private void addSplit(Transaction transaction, User user, String amount) {
        TransactionSplit split = new TransactionSplit();
        split.setTransaction(transaction);
        split.setUser(user);
        split.setShareAmount(new BigDecimal(amount));
        transaction.getSplits().add(split);
    }

    private JourneySettlement createSettlement(
            User from,
            User to,
            String amount,
            SettlementStatus status
    ) {
        JourneySettlement settlement = new JourneySettlement();
        settlement.setJourney(journey);
        settlement.setFromUser(from);
        settlement.setToUser(to);
        settlement.setAmount(new BigDecimal(amount));
        settlement.setCurrency(Currency.USD);
        settlement.setStatus(status);
        settlement.setCreatedBy(from);
        return settlement;
    }

    private void assertDebt(
            DebtResponse debt,
            User from,
            User to,
            String amount
    ) {
        assertEquals(from.getId(), debt.getFromUserId());
        assertEquals(to.getId(), debt.getToUserId());
        assertEquals(new BigDecimal(amount), debt.getAmount());
        assertEquals(Currency.USD, debt.getCurrency());
    }

    private User createUser(
            Long id,
            String firstName,
            String lastName,
            String email
    ) {
        User user = new User();
        user.setId(id);
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setEmail(email);
        return user;
    }
}
