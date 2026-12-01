package com.fortuneterm.journeyledger.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.core.Authentication;

import com.fortuneterm.journeyledger.dto.DebtResponse;
import com.fortuneterm.journeyledger.dto.JourneyBalanceResponse;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.Transaction;
import com.fortuneterm.journeyledger.entity.TransactionSplit;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionType;
import com.fortuneterm.journeyledger.exception.InvalidCredentialsException;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.TransactionRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

import com.fortuneterm.journeyledger.entity.JourneySettlement;
import com.fortuneterm.journeyledger.repository.JourneySettlementRepository;

@ExtendWith(MockitoExtension.class)
class JourneyBalanceServiceTest {

    @Mock
    private JourneyRepository journeyRepository;

    @Mock
    private TransactionRepository transactionRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private JourneyShareService journeyShareService;

    @Mock
    private Authentication authentication;

    @InjectMocks
    private JourneyBalanceService journeyBalanceService;

    @Mock
    private JourneySettlementRepository journeySettlementRepository;

    private Journey journey;
    private User owner;
    private User user2;
    private User user3;

    @BeforeEach
    void setUp() {
        owner = createUser(
                1L,
                "Nam",
                "Ho",
                "nam@example.com"
        );

        user2 = createUser(
                2L,
                "Friend",
                "Two",
                "two@example.com"
        );

        user3 = createUser(
                3L,
                "Friend",
                "Three",
                "three@example.com"
        );

        journey = new Journey();
        journey.setId(10L);
        journey.setJourneyName("Vietnam Trip");
        journey.setUser(owner);

        when(authentication.getName())
                .thenReturn(owner.getEmail());

        when(userRepository.findByEmail(owner.getEmail()))
                .thenReturn(Optional.of(owner));

        when(journeyRepository.findById(10L))
                .thenReturn(Optional.of(journey));
    }

    @Test
    void getJourneyBalance_shouldCalculateDebtsForOneExpense() {
        Transaction transaction = createTransaction(
                owner,
                new BigDecimal("90.00"),
                TransactionType.EXPENSE,
                SplitType.EQUAL
        );

        addSplit(transaction, owner, "30.00");
        addSplit(transaction, user2, "30.00");
        addSplit(transaction, user3, "30.00");

        when(transactionRepository.findByJourney(journey))
                .thenReturn(List.of(transaction));

        JourneyBalanceResponse response =
                journeyBalanceService.getJourneyBalance(
                        10L,
                        authentication
                );

        assertEquals(10L, response.getJourneyId());
        assertEquals("Vietnam Trip", response.getJourneyName());
        assertEquals(2, response.getDebts().size());

        DebtResponse firstDebt = response.getDebts().get(0);
        DebtResponse secondDebt = response.getDebts().get(1);

        assertEquals(user2.getId(), firstDebt.getFromUserId());
        assertEquals(owner.getId(), firstDebt.getToUserId());
        assertEquals(
                new BigDecimal("30.00"),
                firstDebt.getAmount()
        );
        assertEquals(Currency.USD, firstDebt.getCurrency());

        assertEquals(user3.getId(), secondDebt.getFromUserId());
        assertEquals(owner.getId(), secondDebt.getToUserId());
        assertEquals(
                new BigDecimal("30.00"),
                secondDebt.getAmount()
        );

        verify(journeyShareService)
                .validateReadAccess(journey, owner);
    }

    @Test
    void getJourneyBalance_shouldNetMultipleTransactions() {
        Transaction ownerPaid = createTransaction(
                owner,
                new BigDecimal("90.00"),
                TransactionType.EXPENSE,
                SplitType.EQUAL
        );

        addSplit(ownerPaid, owner, "30.00");
        addSplit(ownerPaid, user2, "30.00");
        addSplit(ownerPaid, user3, "30.00");

        Transaction user2Paid = createTransaction(
                user2,
                new BigDecimal("60.00"),
                TransactionType.EXPENSE,
                SplitType.EQUAL
        );

        addSplit(user2Paid, owner, "30.00");
        addSplit(user2Paid, user2, "30.00");

        when(transactionRepository.findByJourney(journey))
                .thenReturn(List.of(ownerPaid, user2Paid));

        JourneyBalanceResponse response =
                journeyBalanceService.getJourneyBalance(
                        10L,
                        authentication
                );

        assertEquals(1, response.getDebts().size());

        DebtResponse debt = response.getDebts().get(0);

        assertEquals(user3.getId(), debt.getFromUserId());
        assertEquals(owner.getId(), debt.getToUserId());
        assertEquals(
                new BigDecimal("30.00"),
                debt.getAmount()
        );
        assertEquals(Currency.USD, debt.getCurrency());
    }

    @Test
    void getJourneyBalance_shouldIgnoreDepositAndNoSplitExpense() {
        Transaction deposit = createTransaction(
                null,
                new BigDecimal("100.00"),
                TransactionType.DEPOSIT,
                SplitType.NONE
        );

        Transaction noSplitExpense = createTransaction(
                owner,
                new BigDecimal("50.00"),
                TransactionType.EXPENSE,
                SplitType.NONE
        );

        when(transactionRepository.findByJourney(journey))
                .thenReturn(List.of(
                        deposit,
                        noSplitExpense
                ));

        JourneyBalanceResponse response =
                journeyBalanceService.getJourneyBalance(
                        10L,
                        authentication
                );

        assertEquals(0, response.getDebts().size());
    }

    @Test
    void getJourneyBalance_shouldRejectUserWithoutReadAccess() {
        doThrow(new InvalidCredentialsException(
                "You do not have access to this journey"
        )).when(journeyShareService)
                .validateReadAccess(journey, owner);

        assertThrows(
                InvalidCredentialsException.class,
                () -> journeyBalanceService.getJourneyBalance(
                        10L,
                        authentication
                )
        );

        verifyNoInteractions(transactionRepository);
    }

    private Transaction createTransaction(
            User payer,
            BigDecimal amount,
            TransactionType type,
            SplitType splitType
    ) {
        Transaction transaction = new Transaction();

        transaction.setJourney(journey);
        transaction.setPaidBy(payer);
        transaction.setAmount(amount);
        transaction.setCurrency(Currency.USD);
        transaction.setType(type);
        transaction.setSplitType(splitType);
        transaction.setSplits(new ArrayList<>());

        return transaction;
    }

    private void addSplit(
            Transaction transaction,
            User user,
            String amount
    ) {
        TransactionSplit split = new TransactionSplit();

        split.setTransaction(transaction);
        split.setUser(user);
        split.setShareAmount(new BigDecimal(amount));

        transaction.getSplits().add(split);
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

    @Test
    void getJourneyBalance_shouldReduceDebtAfterSettlement() {
        Transaction transaction = createTransaction(
                owner,
                new BigDecimal("60.00"),
                TransactionType.EXPENSE,
                SplitType.EQUAL
        );

        addSplit(transaction, owner, "30.00");
        addSplit(transaction, user2, "30.00");

        JourneySettlement settlement = new JourneySettlement();
        settlement.setJourney(journey);
        settlement.setFromUser(user2);
        settlement.setToUser(owner);
        settlement.setAmount(new BigDecimal("20.00"));
        settlement.setCurrency(Currency.USD);
        settlement.setCreatedBy(owner);

        when(transactionRepository.findByJourney(journey))
                .thenReturn(List.of(transaction));

        when(journeySettlementRepository.findByJourney(journey))
                .thenReturn(List.of(settlement));

        JourneyBalanceResponse response =
                journeyBalanceService.getJourneyBalance(
                        10L,
                        authentication
                );

        assertEquals(1, response.getDebts().size());

        DebtResponse debt = response.getDebts().get(0);

        assertEquals(user2.getId(), debt.getFromUserId());
        assertEquals(owner.getId(), debt.getToUserId());
        assertEquals(
                new BigDecimal("10.00"),
                debt.getAmount()
        );
        assertEquals(Currency.USD, debt.getCurrency());
    }
}