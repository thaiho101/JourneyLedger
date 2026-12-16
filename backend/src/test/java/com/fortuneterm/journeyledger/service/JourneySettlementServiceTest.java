package com.fortuneterm.journeyledger.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.core.Authentication;

import com.fortuneterm.journeyledger.dto.CreateSettlementRequest;
import com.fortuneterm.journeyledger.dto.DebtResponse;
import com.fortuneterm.journeyledger.dto.JourneyBalanceResponse;
import com.fortuneterm.journeyledger.dto.RejectSettlementRequest;
import com.fortuneterm.journeyledger.dto.SettlementResponse;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneySettlement;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SettlementStatus;
import com.fortuneterm.journeyledger.exception.InvalidCredentialsException;
import com.fortuneterm.journeyledger.exception.InvalidSettlementException;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.JourneySettlementRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class JourneySettlementServiceTest {

    @Mock private JourneyRepository journeyRepository;
    @Mock private JourneySettlementRepository settlementRepository;
    @Mock private UserRepository userRepository;
    @Mock private JourneyShareService journeyShareService;
    @Mock private JourneyBalanceService journeyBalanceService;
    @Mock private com.fortuneterm.journeyledger.repository.AppNotificationRepository notificationRepository;
    @Mock private Authentication authentication;

    @InjectMocks
    private JourneySettlementService settlementService;

    private Journey journey;
    private User debtor;
    private User creditor;
    private User outsider;

    @BeforeEach
    void setUp() {
        debtor = createUser(1L, "Debtor", "One", "debtor@example.com");
        creditor = createUser(2L, "Creditor", "Two", "creditor@example.com");
        outsider = createUser(3L, "Other", "User", "other@example.com");

        journey = new Journey();
        journey.setId(10L);
        journey.setJourneyName("Vietnam Trip");
        journey.setUser(creditor);
    }

    @Test
    void createSettlement_shouldCreatePendingPayment() {
        prepareCreate("30.00", List.of());
        CreateSettlementRequest request = createRequest("10.00");
        request.setNote("Paid by Zelle");

        when(settlementRepository.save(any(JourneySettlement.class)))
                .thenAnswer(invocation -> {
                    JourneySettlement saved = invocation.getArgument(0);
                    saved.setId(100L);
                    return saved;
                });

        SettlementResponse response = settlementService.createSettlement(
                10L, request, authentication
        );

        assertEquals(100L, response.getId());
        assertEquals(SettlementStatus.PENDING, response.getStatus());
        assertEquals(debtor.getId(), response.getFromUserId());
        assertEquals(creditor.getId(), response.getToUserId());
        assertEquals(new BigDecimal("10.00"), response.getAmount());
        assertEquals("Paid by Zelle", response.getNote());
        assertNotNull(response.getCreatedAt());
        assertNotNull(response.getSettledAt());
    }

    @Test
    void createSettlement_shouldReserveExistingPendingAmount() {
        JourneySettlement existingPending = createSettlement(
                40L, "20.00", SettlementStatus.PENDING
        );
        prepareCreate("30.00", List.of(existingPending));

        InvalidSettlementException exception = assertThrows(
                InvalidSettlementException.class,
                () -> settlementService.createSettlement(
                        10L, createRequest("15.00"), authentication
                )
        );

        assertEquals(
                "The underlying debts changed. Refresh balances and review this payment.",
                exception.getMessage()
        );
        verify(settlementRepository, never())
                .save(any(JourneySettlement.class));
    }

    @Test
    void createSettlement_shouldRejectWhenCurrentUserIsNotDebtor() {
        prepareBase(creditor);
        CreateSettlementRequest request = createRequest("10.00");
        when(userRepository.findById(debtor.getId()))
                .thenReturn(Optional.of(debtor));
        when(userRepository.findById(creditor.getId()))
                .thenReturn(Optional.of(creditor));

        assertThrows(
                InvalidCredentialsException.class,
                () -> settlementService.createSettlement(
                        10L, request, authentication
                )
        );

        verify(settlementRepository, never())
                .save(any(JourneySettlement.class));
    }

    @Test
    void createSettlement_shouldRejectWhenNoDebtExists() {
        prepareBase(debtor);
        prepareParticipantUsers();
        when(journeyBalanceService.loadPairDebts(journey)).thenReturn(new PairDebts());

        assertThrows(
                InvalidSettlementException.class,
                () -> settlementService.createSettlement(
                        10L, createRequest("10.00"), authentication
                )
        );
    }

    @Test
    void confirmSettlement_shouldAllowRecipientAndConfirmPayment() {
        prepareBase(creditor);
        JourneySettlement settlement = createSettlement(
                50L, "10.00", SettlementStatus.PENDING
        );
        when(settlementRepository.findByIdAndJourney(50L, journey))
                .thenReturn(Optional.of(settlement));
        when(journeyBalanceService.getJourneyBalance(10L, authentication))
                .thenReturn(balance("30.00"));
        when(settlementRepository.save(settlement)).thenReturn(settlement);

        SettlementResponse response = settlementService.confirmSettlement(
                10L, 50L, authentication
        );

        assertEquals(SettlementStatus.CONFIRMED, response.getStatus());
        assertEquals(creditor.getId(), response.getRespondedByUserId());
        assertNotNull(response.getRespondedAt());
        verify(notificationRepository).save(argThat(notification ->
                "PAYMENT_CONFIRMED".equals(notification.getKind())
                        && debtor.getId().equals(notification.getRecipientId())
                        && Long.valueOf(50L).equals(notification.getSourceId())));
    }

    @Test
    void confirmSettlement_shouldRejectDebtorOrOtherUser() {
        prepareBase(debtor);
        JourneySettlement settlement = createSettlement(
                51L, "10.00", SettlementStatus.PENDING
        );
        when(settlementRepository.findByIdAndJourney(51L, journey))
                .thenReturn(Optional.of(settlement));

        assertThrows(
                InvalidCredentialsException.class,
                () -> settlementService.confirmSettlement(
                        10L, 51L, authentication
                )
        );
        verify(settlementRepository, never()).save(settlement);
    }

    @Test
    void confirmSettlement_shouldRejectIfDebtChangedBelowPayment() {
        prepareBase(creditor);
        JourneySettlement settlement = createSettlement(
                52L, "20.00", SettlementStatus.PENDING
        );
        when(settlementRepository.findByIdAndJourney(52L, journey))
                .thenReturn(Optional.of(settlement));
        when(journeyBalanceService.getJourneyBalance(10L, authentication))
                .thenReturn(balance("10.00"));

        assertThrows(
                InvalidSettlementException.class,
                () -> settlementService.confirmSettlement(
                        10L, 52L, authentication
                )
        );
        verify(settlementRepository, never()).save(settlement);
    }

    @Test
    void rejectSettlement_shouldAllowRecipientAndKeepReason() {
        prepareBase(creditor);
        JourneySettlement settlement = createSettlement(
                60L, "10.00", SettlementStatus.PENDING
        );
        when(settlementRepository.findByIdAndJourney(60L, journey))
                .thenReturn(Optional.of(settlement));
        when(settlementRepository.save(settlement)).thenReturn(settlement);

        RejectSettlementRequest request = new RejectSettlementRequest();
        request.setReason("Payment not received");

        SettlementResponse response = settlementService.rejectSettlement(
                10L, 60L, request, authentication
        );

        assertEquals(SettlementStatus.REJECTED, response.getStatus());
        assertEquals("Payment not received", response.getRejectionReason());
        assertEquals(creditor.getId(), response.getRespondedByUserId());
        verify(notificationRepository).save(argThat(notification ->
                "PAYMENT_REJECTED".equals(notification.getKind())
                        && debtor.getId().equals(notification.getRecipientId())
                        && Long.valueOf(60L).equals(notification.getSourceId())));
    }

    @Test
    void rejectSettlement_shouldRequireReason() {
        prepareBase(creditor);
        JourneySettlement settlement = createSettlement(
                61L, "10.00", SettlementStatus.PENDING
        );
        when(settlementRepository.findByIdAndJourney(61L, journey))
                .thenReturn(Optional.of(settlement));

        RejectSettlementRequest request = new RejectSettlementRequest();
        request.setReason("   ");

        assertThrows(
                InvalidSettlementException.class,
                () -> settlementService.rejectSettlement(
                        10L, 61L, request, authentication
                )
        );
        verify(settlementRepository, never()).save(settlement);
    }

    @Test
    void cancelSettlement_shouldAllowDebtorAndPreserveRecord() {
        prepareBase(debtor);
        JourneySettlement settlement = createSettlement(
                70L, "10.00", SettlementStatus.PENDING
        );
        when(settlementRepository.findByIdAndJourney(70L, journey))
                .thenReturn(Optional.of(settlement));
        when(settlementRepository.save(settlement)).thenReturn(settlement);

        SettlementResponse response = settlementService.cancelSettlement(
                10L, 70L, authentication
        );

        assertEquals(SettlementStatus.CANCELLED, response.getStatus());
        assertEquals(debtor.getId(), response.getRespondedByUserId());
        verify(notificationRepository).save(argThat(notification ->
                "PAYMENT_CANCELLED".equals(notification.getKind())
                        && creditor.getId().equals(notification.getRecipientId())
                        && Long.valueOf(70L).equals(notification.getSourceId())));
        verify(settlementRepository).save(settlement);
        verify(settlementRepository, never()).delete(settlement);
    }

    @Test
    void cancelSettlement_shouldRejectRecipient() {
        prepareBase(creditor);
        JourneySettlement settlement = createSettlement(
                71L, "10.00", SettlementStatus.PENDING
        );
        when(settlementRepository.findByIdAndJourney(71L, journey))
                .thenReturn(Optional.of(settlement));

        assertThrows(
                InvalidCredentialsException.class,
                () -> settlementService.cancelSettlement(
                        10L, 71L, authentication
                )
        );
        verify(settlementRepository, never()).save(settlement);
    }

    @Test
    void statusChange_shouldRejectAlreadyProcessedPayment() {
        prepareBase(creditor);
        JourneySettlement settlement = createSettlement(
                80L, "10.00", SettlementStatus.CONFIRMED
        );
        when(settlementRepository.findByIdAndJourney(80L, journey))
                .thenReturn(Optional.of(settlement));

        InvalidSettlementException exception = assertThrows(
                InvalidSettlementException.class,
                () -> settlementService.confirmSettlement(
                        10L, 80L, authentication
                )
        );

        assertEquals(
                "Only a pending payment can be changed",
                exception.getMessage()
        );
    }

    @Test
    void getSettlements_shouldReturnPaymentHistory() {
        prepareBase(creditor);
        JourneySettlement confirmed = createSettlement(
                90L, "10.00", SettlementStatus.CONFIRMED
        );
        confirmed.setRespondedBy(creditor);
        confirmed.setRespondedAt(LocalDateTime.now());
        when(settlementRepository.findByJourneyOrderBySettledAtDesc(journey))
                .thenReturn(List.of(confirmed));

        List<SettlementResponse> history = settlementService.getSettlements(
                10L, authentication
        );

        assertEquals(1, history.size());
        assertEquals(SettlementStatus.CONFIRMED, history.get(0).getStatus());
    }

    @Test
    void directPaymentThenOffsetUsesOnlyRemainingDebt() {
        PairDebts pairs = new PairDebts();
        List<Long> path = List.of(1L, 2L, 3L);
        pairs.add(Currency.USD, 1L, 2L, new BigDecimal("100.00"));
        pairs.add(Currency.USD, 2L, 3L, new BigDecimal("100.00"));

        JourneySettlement direct = createSettlement(101L, "40.00", SettlementStatus.PENDING);
        assertEquals(new BigDecimal("60.00"), pairs.available(Currency.USD, path, List.of(direct)));

        pairs.include(direct);
        assertEquals(new BigDecimal("60.00"), pairs.available(Currency.USD, path, List.of()));

        JourneySettlement offset = createSettlement(102L, "60.00", SettlementStatus.CONFIRMED);
        offset.setToUser(outsider);
        offset.getDebtPath().addAll(path);
        pairs.include(offset);
        assertEquals(BigDecimal.ZERO, pairs.available(Currency.USD, path, List.of()));
        assertEquals(new BigDecimal("40.00"), pairs.available(Currency.USD, List.of(2L, 3L), List.of()));
        assertEquals(BigDecimal.ZERO, pairs.available(Currency.THB, List.of(2L, 3L), List.of()));
    }

    @Test
    void confirmOffsetRejectsWhenAnotherPaymentConsumedPartOfItsPath() {
        prepareBase(outsider);
        JourneySettlement offset = createSettlement(103L, "100.00", SettlementStatus.PENDING);
        offset.setToUser(outsider);
        offset.getDebtPath().addAll(List.of(1L, 2L, 3L));
        when(settlementRepository.findByIdAndJourney(103L, journey)).thenReturn(Optional.of(offset));

        PairDebts pairs = new PairDebts();
        pairs.add(Currency.USD, 1L, 2L, new BigDecimal("60.00"));
        pairs.add(Currency.USD, 2L, 3L, new BigDecimal("100.00"));
        when(journeyBalanceService.loadPairDebts(journey)).thenReturn(pairs);

        assertThrows(InvalidSettlementException.class,
                () -> settlementService.confirmSettlement(10L, 103L, authentication));
        assertEquals(SettlementStatus.PENDING, offset.getStatus());
        verify(settlementRepository, never()).save(offset);
    }

    @Test
    void retryWithSameRequestIdReturnsOriginalPayment() {
        prepareBase(debtor);
        prepareParticipantUsers();
        var request = createRequest("10.00");
        request.setRequestId(java.util.UUID.randomUUID());
        JourneySettlement saved = createSettlement(104L, "10.00", SettlementStatus.PENDING);
        saved.setRequestId(request.getRequestId().toString());
        saved.getDebtPath().addAll(List.of(debtor.getId(), creditor.getId()));
        when(settlementRepository.findByJourney(journey)).thenReturn(List.of(saved));

        assertEquals(104L, settlementService.createSettlement(10L, request, authentication).getId());
        verify(settlementRepository, never()).save(any(JourneySettlement.class));
    }

    private void prepareCreate(
            String debtAmount,
            List<JourneySettlement> pending
    ) {
        prepareBase(debtor);
        prepareParticipantUsers();
        PairDebts pairs = new PairDebts();
        pairs.add(Currency.USD, debtor.getId(), creditor.getId(), new BigDecimal(debtAmount));
        when(journeyBalanceService.loadPairDebts(journey)).thenReturn(pairs);
        when(settlementRepository.findByJourneyAndStatus(
                journey, SettlementStatus.PENDING
        )).thenReturn(pending);
    }

    private void prepareBase(User currentUser) {
        when(authentication.getName()).thenReturn(currentUser.getEmail());
        when(userRepository.findByEmail(currentUser.getEmail()))
                .thenReturn(Optional.of(currentUser));
        when(journeyRepository.findById(10L))
                .thenReturn(Optional.of(journey));
    }

    private void prepareParticipantUsers() {
        when(userRepository.findById(debtor.getId()))
                .thenReturn(Optional.of(debtor));
        when(userRepository.findById(creditor.getId()))
                .thenReturn(Optional.of(creditor));
    }

    private JourneyBalanceResponse balance(String amount) {
        DebtResponse debt = new DebtResponse(
                debtor.getId(), fullName(debtor), debtor.getEmail(),
                creditor.getId(), fullName(creditor), creditor.getEmail(),
                new BigDecimal(amount), Currency.USD
        );
        return new JourneyBalanceResponse(
                10L, journey.getJourneyName(), List.of(debt)
        );
    }

    private CreateSettlementRequest createRequest(String amount) {
        CreateSettlementRequest request = new CreateSettlementRequest();
        request.setFromUserId(debtor.getId());
        request.setToUserId(creditor.getId());
        request.setAmount(new BigDecimal(amount));
        request.setCurrency(Currency.USD);
        return request;
    }

    private JourneySettlement createSettlement(
            Long id,
            String amount,
            SettlementStatus status
    ) {
        JourneySettlement settlement = new JourneySettlement();
        settlement.setId(id);
        settlement.setJourney(journey);
        settlement.setFromUser(debtor);
        settlement.setToUser(creditor);
        settlement.setAmount(new BigDecimal(amount));
        settlement.setCurrency(Currency.USD);
        settlement.setStatus(status);
        settlement.setCreatedBy(debtor);
        settlement.setCreatedAt(LocalDateTime.now());
        settlement.setSettledAt(LocalDateTime.now());
        return settlement;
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

    private String fullName(User user) {
        return (user.getFirstName() + " " + user.getLastName()).trim();
    }
}
