package com.fortuneterm.journeyledger.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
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
import com.fortuneterm.journeyledger.dto.SettlementResponse;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneySettlement;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.exception.InvalidCredentialsException;
import com.fortuneterm.journeyledger.exception.InvalidSettlementException;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.JourneySettlementRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.fortuneterm.journeyledger.exception.SettlementNotFoundException;

@ExtendWith(MockitoExtension.class)
class JourneySettlementServiceTest {

    @Mock
    private JourneyRepository journeyRepository;

    @Mock
    private JourneySettlementRepository settlementRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private JourneyShareService journeyShareService;

    @Mock
    private JourneyBalanceService journeyBalanceService;

    @Mock
    private Authentication authentication;

    @InjectMocks
    private JourneySettlementService settlementService;

    private Journey journey;
    private User owner;
    private User debtor;

    @BeforeEach
    void setUp() {
        owner = createUser(
                1L,
                "Nam",
                "Ho",
                "nam@example.com"
        );

        debtor = createUser(
                2L,
                "Friend",
                "Two",
                "friend@example.com"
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
    void createSettlement_shouldSettleEntireDebt() {
        CreateSettlementRequest request =
                createRequest("30.00", debtor.getId(), owner.getId());

        prepareUsersAndDebt("30.00");

        when(settlementRepository.save(
                any(JourneySettlement.class)
        )).thenAnswer(invocation -> {
            JourneySettlement settlement =
                    invocation.getArgument(0);

            settlement.setId(100L);
            return settlement;
        });

        SettlementResponse response =
                settlementService.createSettlement(
                        10L,
                        request,
                        authentication
                );

        assertEquals(100L, response.getId());
        assertEquals(debtor.getId(), response.getFromUserId());
        assertEquals(owner.getId(), response.getToUserId());
        assertEquals(
                new BigDecimal("30.00"),
                response.getAmount()
        );
        assertEquals(Currency.USD, response.getCurrency());
        assertEquals(owner.getId(), response.getCreatedByUserId());
        assertNotNull(response.getSettledAt());
    }

    @Test
    void createSettlement_shouldAllowPartialPayment() {
        CreateSettlementRequest request =
                createRequest("10.00", debtor.getId(), owner.getId());

        prepareUsersAndDebt("30.00");

        when(settlementRepository.save(
                any(JourneySettlement.class)
        )).thenAnswer(invocation -> {
            JourneySettlement settlement =
                    invocation.getArgument(0);

            settlement.setId(101L);
            return settlement;
        });

        SettlementResponse response =
                settlementService.createSettlement(
                        10L,
                        request,
                        authentication
                );

        assertEquals(
                new BigDecimal("10.00"),
                response.getAmount()
        );
    }

    @Test
    void createSettlement_shouldRejectWhenNoDebtExists() {
        CreateSettlementRequest request =
                createRequest("10.00", debtor.getId(), owner.getId());

        when(userRepository.findById(debtor.getId()))
                .thenReturn(Optional.of(debtor));

        when(userRepository.findById(owner.getId()))
                .thenReturn(Optional.of(owner));

        when(journeyBalanceService.getJourneyBalance(
                10L,
                authentication
        )).thenReturn(
                new JourneyBalanceResponse(
                        10L,
                        journey.getJourneyName(),
                        List.of()
                )
        );

        assertThrows(
                InvalidSettlementException.class,
                () -> settlementService.createSettlement(
                        10L,
                        request,
                        authentication
                )
        );

        verifyNoInteractions(settlementRepository);
    }

    @Test
    void createSettlement_shouldRejectPaymentAboveDebt() {
        CreateSettlementRequest request =
                createRequest("50.00", debtor.getId(), owner.getId());

        prepareUsersAndDebt("30.00");

        InvalidSettlementException exception =
                assertThrows(
                        InvalidSettlementException.class,
                        () -> settlementService.createSettlement(
                                10L,
                                request,
                                authentication
                        )
                );

        assertEquals(
                "Settlement amount cannot exceed the outstanding debt",
                exception.getMessage()
        );

        verifyNoInteractions(settlementRepository);
    }

    @Test
    void createSettlement_shouldRejectSameFromAndToUser() {
        CreateSettlementRequest request =
                createRequest("10.00", debtor.getId(), debtor.getId());

        when(userRepository.findById(debtor.getId()))
                .thenReturn(Optional.of(debtor));

        InvalidSettlementException exception =
                assertThrows(
                        InvalidSettlementException.class,
                        () -> settlementService.createSettlement(
                                10L,
                                request,
                                authentication
                        )
                );

        assertEquals(
                "A user cannot settle a debt with themselves",
                exception.getMessage()
        );

        verifyNoInteractions(settlementRepository);
        verifyNoInteractions(journeyBalanceService);
    }

    @Test
    void createSettlement_shouldRejectUserWithoutEditAccess() {
        CreateSettlementRequest request =
                createRequest("10.00", debtor.getId(), owner.getId());

        doThrow(new InvalidCredentialsException(
                "You do not have permission to edit this journey"
        )).when(journeyShareService)
                .validateEditAccess(journey, owner);

        assertThrows(
                InvalidCredentialsException.class,
                () -> settlementService.createSettlement(
                        10L,
                        request,
                        authentication
                )
        );

        verifyNoInteractions(settlementRepository);
        verifyNoInteractions(journeyBalanceService);
    }

    private void prepareUsersAndDebt(String debtAmount) {
        when(userRepository.findById(debtor.getId()))
                .thenReturn(Optional.of(debtor));

        when(userRepository.findById(owner.getId()))
                .thenReturn(Optional.of(owner));

        DebtResponse debt = new DebtResponse(
                debtor.getId(),
                getFullName(debtor),
                debtor.getEmail(),
                owner.getId(),
                getFullName(owner),
                owner.getEmail(),
                new BigDecimal(debtAmount),
                Currency.USD
        );

        when(journeyBalanceService.getJourneyBalance(
                10L,
                authentication
        )).thenReturn(
                new JourneyBalanceResponse(
                        10L,
                        journey.getJourneyName(),
                        List.of(debt)
                )
        );
    }

    private CreateSettlementRequest createRequest(
            String amount,
            Long fromUserId,
            Long toUserId
    ) {
        CreateSettlementRequest request =
                new CreateSettlementRequest();

        request.setFromUserId(fromUserId);
        request.setToUserId(toUserId);
        request.setAmount(new BigDecimal(amount));
        request.setCurrency(Currency.USD);

        return request;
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

    private String getFullName(User user) {
        return (
                user.getFirstName()
                + " "
                + user.getLastName()
        ).trim();
    }

    @Test
    void deleteSettlement_shouldAllowJourneyOwner() {
        JourneySettlement settlement = createSettlementEntity(
                debtor
        );

        when(settlementRepository.findByIdAndJourney(
                1L,
                journey
        )).thenReturn(Optional.of(settlement));

        settlementService.deleteSettlement(
                10L,
                1L,
                authentication
        );

        verify(settlementRepository).delete(settlement);
    }

    @Test
    void deleteSettlement_shouldAllowSettlementCreator() {
        journey.setUser(debtor);

        JourneySettlement settlement = createSettlementEntity(
                owner
        );

        when(settlementRepository.findByIdAndJourney(
                1L,
                journey
        )).thenReturn(Optional.of(settlement));

        settlementService.deleteSettlement(
                10L,
                1L,
                authentication
        );

        verify(settlementRepository).delete(settlement);
    }

    @Test
    void deleteSettlement_shouldRejectUnrelatedEditor() {
        User anotherOwner = createUser(
                3L,
                "Another",
                "Owner",
                "another@example.com"
        );

        journey.setUser(anotherOwner);

        JourneySettlement settlement = createSettlementEntity(
                debtor
        );

        when(settlementRepository.findByIdAndJourney(
                1L,
                journey
        )).thenReturn(Optional.of(settlement));

        assertThrows(
                InvalidCredentialsException.class,
                () -> settlementService.deleteSettlement(
                        10L,
                        1L,
                        authentication
                )
        );

        verify(settlementRepository, never())
                .delete(settlement);
    }

    @Test
    void deleteSettlement_shouldRejectMissingSettlement() {
        when(settlementRepository.findByIdAndJourney(
                999L,
                journey
        )).thenReturn(Optional.empty());

        assertThrows(
                SettlementNotFoundException.class,
                () -> settlementService.deleteSettlement(
                        10L,
                        999L,
                        authentication
                )
        );
    }

    private JourneySettlement createSettlementEntity(
        User createdBy
    ) {
        JourneySettlement settlement = new JourneySettlement();

        settlement.setId(1L);
        settlement.setJourney(journey);
        settlement.setFromUser(debtor);
        settlement.setToUser(owner);
        settlement.setAmount(new BigDecimal("100000.00"));
        settlement.setCurrency(Currency.VND);
        settlement.setCreatedBy(createdBy);

        return settlement;
    }
}