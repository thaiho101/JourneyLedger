package com.fortuneterm.journeyledger.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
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

import com.fortuneterm.journeyledger.dto.TransactionSplitRequest;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.Transaction;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionType;
import com.fortuneterm.journeyledger.exception.InvalidCredentialsException;
import com.fortuneterm.journeyledger.exception.InvalidTransactionSplitException;
import com.fortuneterm.journeyledger.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class TransactionSplitServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private JourneyShareService journeyShareService;

    @InjectMocks
    private TransactionSplitService transactionSplitService;

    private Journey journey;
    private User owner;
    private User user2;
    private User user3;

    @BeforeEach
    void setUp() {
        owner = createUser(1L, "owner@example.com");
        user2 = createUser(2L, "user2@example.com");
        user3 = createUser(3L, "user3@example.com");

        journey = new Journey();
        journey.setId(10L);
        journey.setUser(owner);
    }

    @Test
    void applySplitConfiguration_shouldUseFallbackPayerForNoSplit() {
        Transaction transaction =
                createExpense(new BigDecimal("50.00"));

        transactionSplitService.applySplitConfiguration(
                transaction,
                null,
                SplitType.NONE,
                List.of(),
                owner
        );

        assertSame(owner, transaction.getPaidBy());
        assertEquals(SplitType.NONE, transaction.getSplitType());
        assertEquals(0, transaction.getSplits().size());

        verify(journeyShareService)
                .validateReadAccess(journey, owner);
    }

    @Test
    void applySplitConfiguration_shouldNotAllowDepositToBeSplit() {
        Transaction transaction = new Transaction();
        transaction.setJourney(journey);
        transaction.setType(TransactionType.DEPOSIT);
        transaction.setAmount(new BigDecimal("100.00"));
        transaction.setSplits(new ArrayList<>());

        InvalidTransactionSplitException exception =
                assertThrows(
                        InvalidTransactionSplitException.class,
                        () -> transactionSplitService.applySplitConfiguration(
                                transaction,
                                owner.getId(),
                                SplitType.EQUAL,
                                List.of(createRequest(owner.getId(), null)),
                                owner
                        )
                );

        assertEquals(
                "A deposit cannot be split",
                exception.getMessage()
        );
    }

    @Test
    void applySplitConfiguration_shouldSplitEquallyAndHandleRemainder() {
        Transaction transaction =
                createExpense(new BigDecimal("100.00"));

        when(userRepository.findById(1L))
                .thenReturn(Optional.of(owner));

        when(userRepository.findById(2L))
                .thenReturn(Optional.of(user2));

        when(userRepository.findById(3L))
                .thenReturn(Optional.of(user3));

        List<TransactionSplitRequest> requests = List.of(
                createRequest(1L, null),
                createRequest(2L, null),
                createRequest(3L, null)
        );

        transactionSplitService.applySplitConfiguration(
                transaction,
                owner.getId(),
                SplitType.EQUAL,
                requests,
                owner
        );

        assertSame(owner, transaction.getPaidBy());
        assertEquals(SplitType.EQUAL, transaction.getSplitType());
        assertEquals(3, transaction.getSplits().size());

        assertEquals(
                new BigDecimal("33.34"),
                transaction.getSplits().get(0).getShareAmount()
        );

        assertEquals(
                new BigDecimal("33.33"),
                transaction.getSplits().get(1).getShareAmount()
        );

        assertEquals(
                new BigDecimal("33.33"),
                transaction.getSplits().get(2).getShareAmount()
        );
    }

    @Test
    void applySplitConfiguration_shouldAssignWholeDongAndRecordIndividualPayments() {
        Transaction transaction = createExpense(new BigDecimal("100000"));
        transaction.setCurrency(Currency.VND);
        when(userRepository.findById(1L)).thenReturn(Optional.of(owner));
        when(userRepository.findById(2L)).thenReturn(Optional.of(user2));
        when(userRepository.findById(3L)).thenReturn(Optional.of(user3));

        TransactionSplitRequest first = createRequest(1L, null);
        first.setPaidAmount(new BigDecimal("66667"));
        TransactionSplitRequest second = createRequest(2L, null);
        second.setPaidAmount(new BigDecimal("33333"));
        TransactionSplitRequest third = createRequest(3L, null);
        third.setPaidAmount(BigDecimal.ZERO);

        transactionSplitService.applySplitConfiguration(
                transaction, null, SplitType.EQUAL, List.of(first, second, third), owner);

        assertNull(transaction.getPaidBy());
        assertEquals(new BigDecimal("33334"), transaction.getSplits().get(0).getShareAmount());
        assertEquals(new BigDecimal("33333"), transaction.getSplits().get(2).getShareAmount());
        assertEquals(new BigDecimal("66667"), transaction.getSplits().get(0).getPaidAmount());
    }

    @Test
    void applySplitConfiguration_shouldApplyExactSplit() {
        Transaction transaction =
                createExpense(new BigDecimal("100.00"));

        when(userRepository.findById(1L))
                .thenReturn(Optional.of(owner));

        when(userRepository.findById(2L))
                .thenReturn(Optional.of(user2));

        List<TransactionSplitRequest> requests = List.of(
                createRequest(1L, new BigDecimal("60.00")),
                createRequest(2L, new BigDecimal("40.00"))
        );

        transactionSplitService.applySplitConfiguration(
                transaction,
                owner.getId(),
                SplitType.EXACT,
                requests,
                owner
        );

        assertEquals(2, transaction.getSplits().size());

        assertEquals(
                new BigDecimal("60.00"),
                transaction.getSplits().get(0).getShareAmount()
        );

        assertEquals(
                new BigDecimal("40.00"),
                transaction.getSplits().get(1).getShareAmount()
        );
    }

    @Test
    void applySplitConfiguration_shouldRejectIncorrectExactTotal() {
        Transaction transaction =
                createExpense(new BigDecimal("100.00"));

        when(userRepository.findById(1L))
                .thenReturn(Optional.of(owner));

        when(userRepository.findById(2L))
                .thenReturn(Optional.of(user2));

        List<TransactionSplitRequest> requests = List.of(
                createRequest(1L, new BigDecimal("50.00")),
                createRequest(2L, new BigDecimal("40.00"))
        );

        InvalidTransactionSplitException exception =
                assertThrows(
                        InvalidTransactionSplitException.class,
                        () -> transactionSplitService.applySplitConfiguration(
                                transaction,
                                owner.getId(),
                                SplitType.EXACT,
                                requests,
                                owner
                        )
                );

        assertEquals(
                "The sum of split amounts must equal the transaction amount",
                exception.getMessage()
        );
    }

    @Test
    void applySplitConfiguration_shouldRejectParticipantWithoutJourneyAccess() {
        Transaction transaction =
                createExpense(new BigDecimal("50.00"));

        when(userRepository.findById(2L))
                .thenReturn(Optional.of(user2));

        doNothing()
                .when(journeyShareService)
                .validateReadAccess(journey, owner);

        doThrow(new InvalidCredentialsException(
                "You do not have access to this journey"
        )).when(journeyShareService)
                .validateReadAccess(journey, user2);

        List<TransactionSplitRequest> requests = List.of(
                createRequest(2L, null)
        );

        assertThrows(
                InvalidCredentialsException.class,
                () -> transactionSplitService.applySplitConfiguration(
                        transaction,
                        null,
                        SplitType.EQUAL,
                        requests,
                        owner
                )
        );
    }

    private Transaction createExpense(BigDecimal amount) {
        Transaction transaction = new Transaction();
        transaction.setJourney(journey);
        transaction.setType(TransactionType.EXPENSE);
        transaction.setAmount(amount);
        transaction.setSplits(new ArrayList<>());

        return transaction;
    }

    private User createUser(Long id, String email) {
        User user = new User();
        user.setId(id);
        user.setEmail(email);

        return user;
    }

    private TransactionSplitRequest createRequest(
            Long userId,
            BigDecimal shareAmount
    ) {
        TransactionSplitRequest request =
                new TransactionSplitRequest();

        request.setUserId(userId);
        request.setShareAmount(shareAmount);

        return request;
    }
}