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
import com.fortuneterm.journeyledger.dto.RejectSettlementRequest;
import com.fortuneterm.journeyledger.dto.SettlementResponse;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.AppNotification;
import com.fortuneterm.journeyledger.repository.AppNotificationRepository;
import com.fortuneterm.journeyledger.entity.JourneySettlement;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SettlementStatus;
import com.fortuneterm.journeyledger.exception.InvalidCredentialsException;
import com.fortuneterm.journeyledger.exception.InvalidSettlementException;
import com.fortuneterm.journeyledger.exception.JourneyIdNotFoundException;
import com.fortuneterm.journeyledger.exception.SettlementNotFoundException;
import com.fortuneterm.journeyledger.exception.UserNotFoundException;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.JourneySettlementRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class JourneySettlementService {

    private final JourneyRepository journeyRepository;
    private final JourneySettlementRepository settlementRepository;
    private final UserRepository userRepository;
    private final JourneyShareService journeyShareService;
    private final JourneyBalanceService journeyBalanceService;
    private final AppNotificationRepository notificationRepository;

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public SettlementResponse createSettlement(
            Long journeyId,
            CreateSettlementRequest request,
            Authentication authentication
    ) {
        User currentUser = getCurrentUser(authentication);
        journeyRepository.lockById(journeyId);
        Journey journey = getJourney(journeyId);

        journeyShareService.validateReadAccess(journey, currentUser);

        User fromUser = getUser(
                request.getFromUserId(),
                "From-user not found"
        );
        User toUser = getUser(
                request.getToUserId(),
                "To-user not found"
        );

        if (!currentUser.getId().equals(fromUser.getId())) {
            throw new InvalidCredentialsException(
                    "Only the person who owes the money can record this payment"
            );
        }

        validateDifferentUsers(fromUser, toUser);
        journeyShareService.validateReadAccess(journey, fromUser);
        journeyShareService.validateReadAccess(journey, toUser);

        BigDecimal amount = normalizeAmount(request.getAmount());
        List<Long> path = request.getDebtPath() == null
                ? List.of(fromUser.getId(), toUser.getId()) : request.getDebtPath();
        String requestId = request.getRequestId() == null ? null : request.getRequestId().toString();
        if (requestId != null) {
            var existing = settlementRepository.findByJourney(journey).stream()
                    .filter(payment -> fromUser.getId().equals(payment.getFromUser().getId()))
                    .filter(payment -> requestId.equals(payment.getRequestId())).findFirst();
            if (existing.isPresent()) {
                JourneySettlement payment = existing.get();
                if (!payment.getToUser().getId().equals(toUser.getId()) || payment.getCurrency() != request.getCurrency()
                        || payment.getAmount().compareTo(amount) != 0
                        || !payment.getDebtPath().equals(path)) {
                    throw new InvalidSettlementException("Payment request ID was already used for a different payment");
                }
                return toResponse(payment);
            }
        }
        if (path.size() < 2 || path.size() > 3 || new java.util.HashSet<>(path).size() != path.size()
                || !fromUser.getId().equals(path.get(0)) || !toUser.getId().equals(path.get(path.size() - 1))) {
            throw new InvalidSettlementException("Invalid payment allocation");
        }
        requireAvailable(journey, request.getCurrency(), path, amount,
                settlementRepository.findByJourneyAndStatus(journey, SettlementStatus.PENDING));

        JourneySettlement settlement = new JourneySettlement();
        settlement.setJourney(journey);
        settlement.setRequestId(requestId);
        settlement.getDebtPath().addAll(path);
        settlement.setFromUser(fromUser);
        settlement.setToUser(toUser);
        settlement.setAmount(amount);
        settlement.setCurrency(request.getCurrency());
        settlement.setStatus(SettlementStatus.PENDING);
        settlement.setNote(normalizeOptionalText(request.getNote()));
        settlement.setCreatedBy(currentUser);
        settlement.setCreatedAt(LocalDateTime.now());
        settlement.setSettledAt(
                request.getSettledAt() == null
                        ? LocalDateTime.now()
                        : request.getSettledAt()
        );

        JourneySettlement savedSettlement = settlementRepository.save(settlement);
        AppNotification notification = new AppNotification();
        notification.setKind("PAYMENT");
        notification.setSourceId(savedSettlement.getId());
        notification.setJourneyId(journeyId);
        notification.setRecipientId(toUser.getId());
        notificationRepository.save(notification);
        return toResponse(savedSettlement);
    }

    @Transactional(readOnly = true)
    public List<SettlementResponse> getSettlements(
            Long journeyId,
            Authentication authentication
    ) {
        User currentUser = getCurrentUser(authentication);
        Journey journey = getJourney(journeyId);

        journeyShareService.validateReadAccess(journey, currentUser);

        JourneyBalanceResponse balance = journeyBalanceService
                .getJourneyBalance(journeyId, authentication);

        return settlementRepository
                .findByJourneyOrderBySettledAtDesc(journey)
                .stream()
                .map(settlement -> toResponse(settlement, balance))
                .toList();
    }

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public SettlementResponse confirmSettlement(
            Long journeyId,
            Long settlementId,
            Authentication authentication
    ) {
        User currentUser = getCurrentUser(authentication);
        journeyRepository.lockById(journeyId);
        Journey journey = getJourney(journeyId);
        journeyShareService.validateReadAccess(journey, currentUser);

        JourneySettlement settlement = getSettlement(
                journey,
                settlementId
        );

        if (!settlement.getToUser().getId().equals(currentUser.getId())) {
            throw new InvalidCredentialsException(
                    "Only the person receiving the payment can confirm it"
            );
        }

        if (settlement.getStatus() == SettlementStatus.CONFIRMED && !settlement.getDebtPath().isEmpty()) {
            return toResponse(settlement);
        }
        requirePending(settlement);
        if (!settlement.getDebtPath().isEmpty()) {
            requireAvailable(journey, settlement.getCurrency(), settlement.getDebtPath(), settlement.getAmount(), List.of());
        } else {
            DebtResponse debt = getOutstandingDebt(
                    journeyId,
                    settlement.getFromUser(),
                    settlement.getToUser(),
                    settlement.getCurrency(),
                    authentication
            );

            if (settlement.getAmount().compareTo(debt.getAmount()) > 0) {
                throw new InvalidSettlementException(
                        "This payment now exceeds the outstanding debt and cannot be confirmed"
                );
            }

        }

        settlement.setStatus(SettlementStatus.CONFIRMED);
        settlement.setRespondedBy(currentUser);
        settlement.setRespondedAt(LocalDateTime.now());
        settlement.setRejectionReason(null);

        return saveOutcome(settlement, settlement.getFromUser());
    }

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public SettlementResponse rejectSettlement(
            Long journeyId,
            Long settlementId,
            RejectSettlementRequest request,
            Authentication authentication
    ) {
        User currentUser = getCurrentUser(authentication);
        journeyRepository.lockById(journeyId);
        Journey journey = getJourney(journeyId);
        journeyShareService.validateReadAccess(journey, currentUser);

        JourneySettlement settlement = getSettlement(
                journey,
                settlementId
        );
        requirePending(settlement);

        if (!settlement.getToUser().getId().equals(currentUser.getId())) {
            throw new InvalidCredentialsException(
                    "Only the person receiving the payment can reject it"
            );
        }

        settlement.setStatus(SettlementStatus.REJECTED);
        settlement.setRejectionReason(
                normalizeRequiredText(
                        request.getReason(),
                        "Rejection reason is required"
                )
        );
        settlement.setRespondedBy(currentUser);
        settlement.setRespondedAt(LocalDateTime.now());

        return saveOutcome(settlement, settlement.getFromUser());
    }

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public SettlementResponse cancelSettlement(
            Long journeyId,
            Long settlementId,
            Authentication authentication
    ) {
        User currentUser = getCurrentUser(authentication);
        journeyRepository.lockById(journeyId);
        Journey journey = getJourney(journeyId);
        journeyShareService.validateReadAccess(journey, currentUser);

        JourneySettlement settlement = getSettlement(
                journey,
                settlementId
        );
        requirePending(settlement);

        if (!settlement.getFromUser().getId().equals(currentUser.getId())) {
            throw new InvalidCredentialsException(
                    "Only the person who recorded the payment can cancel it"
            );
        }

        settlement.setStatus(SettlementStatus.CANCELLED);
        settlement.setRespondedBy(currentUser);
        settlement.setRespondedAt(LocalDateTime.now());

        return saveOutcome(settlement, settlement.getToUser());
    }

    private void requireAvailable(Journey journey, Currency currency, List<Long> path,
            BigDecimal amount, List<JourneySettlement> pending) {
        BigDecimal available = journeyBalanceService.loadPairDebts(journey).available(currency, path, pending);
        if (amount.compareTo(available) > 0) {
            throw new InvalidSettlementException("The underlying debts changed. Refresh balances and review this payment.");
        }
    }

    private SettlementResponse saveOutcome(JourneySettlement settlement, User recipient) {
        JourneySettlement saved = settlementRepository.save(settlement);
        AppNotification notification = new AppNotification();
        notification.setKind("PAYMENT_" + saved.getStatus().name());
        notification.setSourceId(saved.getId());
        notification.setJourneyId(saved.getJourney().getId());
        notification.setRecipientId(recipient.getId());
        notificationRepository.save(notification);
        return toResponse(saved);
    }

    private DebtResponse getOutstandingDebt(
            Long journeyId,
            User fromUser,
            User toUser,
            Currency currency,
            Authentication authentication
    ) {
        JourneyBalanceResponse balance =
                journeyBalanceService.getJourneyBalance(
                        journeyId,
                        authentication
                );

        return balance.getDebts()
                .stream()
                .filter(debt -> debt.getFromUserId()
                        .equals(fromUser.getId()))
                .filter(debt -> debt.getToUserId()
                        .equals(toUser.getId()))
                .filter(debt -> debt.getCurrency() == currency)
                .findFirst()
                .orElseThrow(() ->
                        new InvalidSettlementException(
                                "No outstanding debt exists between these users in this currency"
                        ));
    }

    private void requirePending(JourneySettlement settlement) {
        if (settlement.getStatus() != SettlementStatus.PENDING) {
            throw new InvalidSettlementException(
                    "Only a pending payment can be changed"
            );
        }
    }

    private JourneySettlement getSettlement(
            Journey journey,
            Long settlementId
    ) {
        return settlementRepository
                .findByIdAndJourney(settlementId, journey)
                .orElseThrow(() ->
                        new SettlementNotFoundException(
                                "Settlement not found"
                        ));
    }

    private void validateDifferentUsers(User fromUser, User toUser) {
        if (fromUser.getId().equals(toUser.getId())) {
            throw new InvalidSettlementException(
                    "A user cannot settle a debt with themselves"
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
            return amount.setScale(2, RoundingMode.UNNECESSARY);
        } catch (ArithmeticException exception) {
            throw new InvalidSettlementException(
                    "Settlement amount cannot have more than two decimal places"
            );
        }
    }

    private String normalizeOptionalText(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }

        return value.trim();
    }

    private String normalizeRequiredText(
            String value,
            String errorMessage
    ) {
        String normalized = normalizeOptionalText(value);

        if (normalized == null) {
            throw new InvalidSettlementException(errorMessage);
        }

        return normalized;
    }

    private User getCurrentUser(Authentication authentication) {
        return userRepository
                .findByEmail(authentication.getName())
                .orElseThrow(() ->
                        new UserNotFoundException("User not found"));
    }

    private User getUser(Long userId, String errorMessage) {
        return userRepository
                .findById(userId)
                .orElseThrow(() ->
                        new UserNotFoundException(errorMessage));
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
        User respondedBy = settlement.getRespondedBy();

        SettlementResponse response = new SettlementResponse();
        response.setId(settlement.getId());
        response.setFromUserId(fromUser.getId());
        response.setFromUserName(getFullName(fromUser));
        response.setFromUserEmail(fromUser.getEmail());
        response.setToUserId(toUser.getId());
        response.setToUserName(getFullName(toUser));
        response.setToUserEmail(toUser.getEmail());
        response.setAmount(settlement.getAmount());
        response.setDebtPath(List.copyOf(settlement.getDebtPath()));
        response.setCurrency(settlement.getCurrency());
        response.setStatus(
                settlement.getStatus() == null
                        ? SettlementStatus.CONFIRMED
                        : settlement.getStatus()
        );
        response.setNote(settlement.getNote());
        response.setRejectionReason(
                settlement.getRejectionReason()
        );
        response.setCreatedByUserId(createdBy.getId());
        response.setCreatedByUserName(getFullName(createdBy));

        if (respondedBy != null) {
            response.setRespondedByUserId(respondedBy.getId());
            response.setRespondedByUserName(
                    getFullName(respondedBy)
            );
        }

        response.setSettledAt(settlement.getSettledAt());
        response.setCreatedAt(settlement.getCreatedAt());
        response.setRespondedAt(settlement.getRespondedAt());

        return response;
    }

    private SettlementResponse toResponse(
            JourneySettlement settlement,
            JourneyBalanceResponse balance
    ) {
        SettlementResponse response = toResponse(settlement);

        if (response.getStatus() != SettlementStatus.PENDING) {
            return response;
        }

        if (!settlement.getDebtPath().isEmpty()) {
            if (settlement.getDebtPath().size() == 2) {
                BigDecimal amount = balance.getDirectPayments().stream()
                        .filter(option -> option.currency() == settlement.getCurrency()
                                && option.debtPath().equals(settlement.getDebtPath()))
                        .map(JourneyBalanceResponse.PaymentOption::amount).findFirst().orElse(BigDecimal.ZERO);
                response.setOutstandingBeforeConfirmation(amount);
                response.setRemainingAfterConfirmation(amount.subtract(settlement.getAmount()).max(BigDecimal.ZERO));
            }
            return response;
        }

        BigDecimal outstanding = balance.getDebts().stream()
                .filter(debt -> debt.getFromUserId().equals(settlement.getFromUser().getId()))
                .filter(debt -> debt.getToUserId().equals(settlement.getToUser().getId()))
                .filter(debt -> debt.getCurrency() == settlement.getCurrency())
                .map(DebtResponse::getAmount)
                .findFirst()
                .orElse(BigDecimal.ZERO);

        response.setOutstandingBeforeConfirmation(outstanding);
        response.setRemainingAfterConfirmation(
                outstanding.subtract(settlement.getAmount()).max(BigDecimal.ZERO)
        );
        return response;
    }

    private String getFullName(User user) {
        return (
                user.getFirstName()
                + " "
                + user.getLastName()
        ).trim();
    }
}
