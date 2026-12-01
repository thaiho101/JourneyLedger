package com.fortuneterm.journeyledger.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.List;

import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fortuneterm.journeyledger.dto.CreateSettlementRequest;
import com.fortuneterm.journeyledger.dto.DebtResponse;
import com.fortuneterm.journeyledger.dto.JourneyBalanceResponse;
import com.fortuneterm.journeyledger.dto.SettlementResponse;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneySettlement;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.exception.InvalidSettlementException;
import com.fortuneterm.journeyledger.exception.JourneyIdNotFoundException;
import com.fortuneterm.journeyledger.exception.UserNotFoundException;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.JourneySettlementRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

import com.fortuneterm.journeyledger.exception.InvalidCredentialsException;
import com.fortuneterm.journeyledger.exception.SettlementNotFoundException;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class JourneySettlementService {

    private final JourneyRepository journeyRepository;
    private final JourneySettlementRepository settlementRepository;
    private final UserRepository userRepository;
    private final JourneyShareService journeyShareService;
    private final JourneyBalanceService journeyBalanceService;

    @Transactional
    public SettlementResponse createSettlement(
            Long journeyId,
            CreateSettlementRequest request,
            Authentication authentication
    ) {
        User currentUser = getCurrentUser(authentication);
        Journey journey = getJourney(journeyId);

        journeyShareService.validateEditAccess(
                journey,
                currentUser
        );

        User fromUser = userRepository
                .findById(request.getFromUserId())
                .orElseThrow(() ->
                        new UserNotFoundException(
                                "From-user not found"
                        ));

        User toUser = userRepository
                .findById(request.getToUserId())
                .orElseThrow(() ->
                        new UserNotFoundException(
                                "To-user not found"
                        ));

        if (fromUser.getId().equals(toUser.getId())) {
            throw new InvalidSettlementException(
                    "A user cannot settle a debt with themselves"
            );
        }

        journeyShareService.validateReadAccess(
                journey,
                fromUser
        );

        journeyShareService.validateReadAccess(
                journey,
                toUser
        );

        BigDecimal amount = normalizeAmount(
                request.getAmount()
        );

        validateOutstandingDebt(
                journeyId,
                fromUser,
                toUser,
                request,
                amount,
                authentication
        );

        JourneySettlement settlement =
                new JourneySettlement();

        settlement.setJourney(journey);
        settlement.setFromUser(fromUser);
        settlement.setToUser(toUser);
        settlement.setAmount(amount);
        settlement.setCurrency(request.getCurrency());
        settlement.setCreatedBy(currentUser);
        settlement.setSettledAt(
                request.getSettledAt() == null
                        ? LocalDateTime.now()
                        : request.getSettledAt()
        );

        JourneySettlement saved =
                settlementRepository.save(settlement);

        return toResponse(saved);
    }

    @Transactional(readOnly = true)
    public List<SettlementResponse> getSettlements(
            Long journeyId,
            Authentication authentication
    ) {
        User currentUser = getCurrentUser(authentication);
        Journey journey = getJourney(journeyId);

        journeyShareService.validateReadAccess(
                journey,
                currentUser
        );

        return settlementRepository
                .findByJourneyOrderBySettledAtDesc(journey)
                .stream()
                .map(this::toResponse)
                .toList();
    }

    private void validateOutstandingDebt(
            Long journeyId,
            User fromUser,
            User toUser,
            CreateSettlementRequest request,
            BigDecimal amount,
            Authentication authentication
    ) {
        JourneyBalanceResponse balance =
                journeyBalanceService.getJourneyBalance(
                        journeyId,
                        authentication
                );

        DebtResponse matchingDebt = balance.getDebts()
                .stream()
                .filter(debt ->
                        debt.getFromUserId()
                                .equals(fromUser.getId())
                )
                .filter(debt ->
                        debt.getToUserId()
                                .equals(toUser.getId())
                )
                .filter(debt ->
                        debt.getCurrency()
                                == request.getCurrency()
                )
                .findFirst()
                .orElseThrow(() ->
                        new InvalidSettlementException(
                                "No outstanding debt exists between these users in this currency"
                        ));

        if (amount.compareTo(matchingDebt.getAmount()) > 0) {
            throw new InvalidSettlementException(
                    "Settlement amount cannot exceed the outstanding debt"
            );
        }
    }

    private BigDecimal normalizeAmount(BigDecimal amount) {
        if (amount == null
                || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new InvalidSettlementException(
                    "Settlement amount must be greater than zero"
            );
        }

        try {
            return amount.setScale(
                    2,
                    RoundingMode.UNNECESSARY
            );
        } catch (ArithmeticException exception) {
            throw new InvalidSettlementException(
                    "Settlement amount cannot have more than two decimal places"
            );
        }
    }

    private User getCurrentUser(
            Authentication authentication
    ) {
        return userRepository
                .findByEmail(authentication.getName())
                .orElseThrow(() ->
                        new UserNotFoundException(
                                "User not found"
                        ));
    }

    private Journey getJourney(Long journeyId) {
        return journeyRepository
                .findById(journeyId)
                .orElseThrow(() ->
                        new JourneyIdNotFoundException(
                                "Journey not found"
                        ));
    }

    private SettlementResponse toResponse(
            JourneySettlement settlement
    ) {
        User fromUser = settlement.getFromUser();
        User toUser = settlement.getToUser();
        User createdBy = settlement.getCreatedBy();

        return new SettlementResponse(
                settlement.getId(),
                fromUser.getId(),
                getFullName(fromUser),
                fromUser.getEmail(),
                toUser.getId(),
                getFullName(toUser),
                toUser.getEmail(),
                settlement.getAmount(),
                settlement.getCurrency(),
                createdBy.getId(),
                getFullName(createdBy),
                settlement.getSettledAt()
        );
    }

    private String getFullName(User user) {
        return (
                user.getFirstName()
                + " "
                + user.getLastName()
        ).trim();
    }

    @Transactional
    public void deleteSettlement(
            Long journeyId,
            Long settlementId,
            Authentication authentication
    ) {
        User currentUser = getCurrentUser(authentication);
        Journey journey = getJourney(journeyId);

        journeyShareService.validateEditAccess(
                journey,
                currentUser
        );

        JourneySettlement settlement = settlementRepository
                .findByIdAndJourney(settlementId, journey)
                .orElseThrow(() ->
                        new SettlementNotFoundException(
                                "Settlement not found"
                        ));

        boolean isJourneyOwner = journey.getUser()
                .getId()
                .equals(currentUser.getId());

        boolean isSettlementCreator = settlement
                .getCreatedBy()
                .getId()
                .equals(currentUser.getId());

        if (!isJourneyOwner && !isSettlementCreator) {
            throw new InvalidCredentialsException(
                    "Only the journey owner or settlement creator can delete this settlement"
            );
        }

        settlementRepository.delete(settlement);
    }
}