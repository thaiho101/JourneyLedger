package com.fortuneterm.journeyledger.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;

import java.util.LinkedHashMap;
import org.springframework.stereotype.Service;

import com.fortuneterm.journeyledger.dto.TransactionSplitRequest;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.Transaction;
import com.fortuneterm.journeyledger.entity.TransactionSplit;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionType;
import com.fortuneterm.journeyledger.exception.InvalidTransactionSplitException;
import com.fortuneterm.journeyledger.exception.UserNotFoundException;
import com.fortuneterm.journeyledger.repository.UserRepository;

import com.fortuneterm.journeyledger.repository.TransactionSplitRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor 
public class TransactionSplitService {
    private final UserRepository userRepository;
    private final JourneyShareService journeyShareService;
    private final TransactionSplitRepository transactionSplitRepository;

    public void applySplitConfiguration(Transaction transaction, 
                                        Long paidByUserId, 
                                        SplitType requestedSplitType, 
                                        List<TransactionSplitRequest> requests, 
                                        User fallbackPayer) {
        SplitType splitType = requestedSplitType == null ? SplitType.NONE : requestedSplitType;

        List<TransactionSplitRequest> safeRequests = requests == null ? List.of() : requests;

        if (!transaction.getSplits().isEmpty()) {
            transaction.getSplits().clear();
            transactionSplitRepository.flush();
        }

        if (transaction.getType() == TransactionType.DEPOSIT) {
            validateDeposit(splitType, safeRequests);

            transaction.setPaidBy(null);
            transaction.setSplitType(SplitType.NONE);
            return;
        }

        boolean multiplePayers = safeRequests.stream().anyMatch(request -> request.getPaidAmount() != null);
        if (multiplePayers && splitType != SplitType.EQUAL && splitType != SplitType.EXACT) {
            throw new InvalidTransactionSplitException("Individual payments require a split expense");
        }

        if (splitType == SplitType.SELF_PAID) {
            transaction.setPaidBy(null);
            transaction.setSplitType(splitType);
            applyEqualSplit(transaction, safeRequests);
            return;
        }

        if (splitType == SplitType.TREAT && paidByUserId == null) {
            throw new InvalidTransactionSplitException("Choose who paid for the group");
        }

        if (multiplePayers && paidByUserId != null) {
            throw new InvalidTransactionSplitException("Choose either a single payer or individual payments");
        }

        User payer = multiplePayers ? null : resolvePayer(transaction.getJourney(), paidByUserId, fallbackPayer);

        transaction.setPaidBy(payer);
        transaction.setSplitType(splitType);

        switch (splitType) {
            case NONE -> validateNoSplit(safeRequests);
            case EQUAL -> applyEqualSplit(transaction, safeRequests);
            case EXACT -> applyExactSplit(transaction, safeRequests);
            case TREAT -> applyTreat(transaction, payer, safeRequests);
            case SELF_PAID -> throw new IllegalStateException("Self-paid expenses are handled before assigning a payer");
        }
        if (multiplePayers) {
            applyIndividualPayments(transaction, safeRequests);
        }
    }

    private void applyIndividualPayments(Transaction transaction, List<TransactionSplitRequest> requests) {
        BigDecimal total = BigDecimal.ZERO;
        int scale = splitScale(transaction);
        for (int index = 0; index < requests.size(); index++) {
            BigDecimal payment = requests.get(index).getPaidAmount();
            try {
                payment = (payment == null ? BigDecimal.ZERO : payment).setScale(scale, RoundingMode.UNNECESSARY);
            } catch (ArithmeticException exception) {
                throw new InvalidTransactionSplitException("Check the decimal places in the amounts paid");
            }
            if (payment.signum() < 0) {
                throw new InvalidTransactionSplitException("Amounts paid must be zero or more");
            }
            transaction.getSplits().get(index).setPaidAmount(payment);
            total = total.add(payment);
        }
        if (total.compareTo(transaction.getAmount()) != 0) {
            throw new InvalidTransactionSplitException("Amounts paid must add up to the expense total");
        }
    }

    private void applyTreat(Transaction transaction, User payer, List<TransactionSplitRequest> requests) {
        if (requests.isEmpty()) {
            return;
        }
        if (requests.size() != 1 || requests.get(0).getShareAmount() != null) {
            throw new InvalidTransactionSplitException("Choose one person to cover the full treat");
        }

        User host = resolveParticipants(transaction.getJourney(), requests).get(0);
        if (!host.getId().equals(payer.getId())) {
            addSplit(transaction, host, normalizeAmount(transaction.getAmount()));
        }
    }

    private User resolvePayer(Journey journey,
                                Long paidByUserId,
                                User fallbackPayer) {
        User payer;

        if (paidByUserId == null) {
            payer = fallbackPayer;
        } else {
            payer = userRepository.findById(paidByUserId).orElseThrow(() -> new UserNotFoundException("Paid-by user not found"));
        }

        if (payer == null) {
            throw new InvalidTransactionSplitException("An expense must have a paid-by user");
        }

        journeyShareService.validateReadAccess(journey, payer);

        return payer;
    }

    private void validateDeposit(SplitType splitType, List<TransactionSplitRequest> requests) {
        if (splitType != SplitType.NONE || !requests.isEmpty()) {
            throw new InvalidTransactionSplitException("A deposit cannot be split");
        }
    }

    private void validateNoSplit(List<TransactionSplitRequest> requests) {
        if (!requests.isEmpty()) {
            throw new InvalidTransactionSplitException("Split participants are not allowed when split type is NONE");
        }
    }

    private void applyEqualSplit(Transaction transaction, List<TransactionSplitRequest> requests) {
        List<User> participants = resolveParticipants(transaction.getJourney(), requests);

        BigDecimal amount = normalizeAmount(transaction.getAmount());

        int scale = splitScale(transaction);
        long totalUnits;

        try {
            totalUnits = amount.movePointRight(scale).longValueExact();
        } catch (ArithmeticException ex) {
            throw new InvalidTransactionSplitException("Transaction amount is too large");
        }

        if (totalUnits < participants.size()) {
            throw new InvalidTransactionSplitException("Transaction amount is too small to split between all participants");
        }

        long baseUnits = totalUnits / participants.size();
        long remainingUnits = totalUnits % participants.size();

        for (int i = 0; i < participants.size(); i++) {
            long userUnits = baseUnits + (i < remainingUnits ? 1 : 0);

            addSplit(transaction, participants.get(i), BigDecimal.valueOf(userUnits, scale));
        }
    }

    private int splitScale(Transaction transaction) {
        return transaction.getCurrency() == Currency.VND
                && transaction.getAmount().stripTrailingZeros().scale() <= 0 ? 0 : 2;
    }

    private void applyExactSplit(Transaction transaction, List<TransactionSplitRequest> requests) {
        List<User> participants = resolveParticipants(transaction.getJourney(), requests);

        BigDecimal transactionAmount = normalizeAmount(transaction.getAmount());

        BigDecimal splitTotal = BigDecimal.ZERO;

        for (int i = 0; i < requests.size(); i++) {
            BigDecimal shareAmount = requests.get(i).getShareAmount();

            if (shareAmount == null) {
                throw new InvalidTransactionSplitException("Share amount is required for an EXACT split");
            }

            BigDecimal normalizedShare = normalizeAmount(shareAmount);
            if (splitScale(transaction) == 0 && normalizedShare.stripTrailingZeros().scale() > 0) {
                throw new InvalidTransactionSplitException("Enter whole share amounts in VND");
            }

            if (normalizedShare.compareTo(BigDecimal.ZERO) <= 0) {
                throw new InvalidTransactionSplitException("Share amount must be greater than zero");
            }

            splitTotal = splitTotal.add(normalizedShare);

            addSplit(transaction, participants.get(i), normalizedShare);
        }

        if (splitTotal.compareTo(transactionAmount) != 0) {
            throw new InvalidTransactionSplitException("The sum of split amounts must equal the transaction amount");
        }
    }

    private List<User> resolveParticipants(Journey journey, List<TransactionSplitRequest> requests) {
        if (requests.isEmpty()) {
             throw new InvalidTransactionSplitException("At least one split participant is required");
        }

        Map<Long, TransactionSplitRequest> uniqueRequests = new LinkedHashMap<>();

        for (TransactionSplitRequest request : requests) {
            if (request.getUserId() == null) {
                throw new InvalidTransactionSplitException("Participant user ID is required");
            }

            if (uniqueRequests.putIfAbsent(request.getUserId(), request) != null) {
                throw new InvalidTransactionSplitException("A participant cannot appear more than once");
            }
        }

        return uniqueRequests.keySet().stream()
                                        .map(userId -> userRepository.findById(userId).orElseThrow(() -> new UserNotFoundException("Split participant not found")))
                                        .peek(user -> journeyShareService.validateReadAccess(journey, user))
                                        .toList();
    }

    private BigDecimal normalizeAmount(BigDecimal amount) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new InvalidTransactionSplitException("Transaction amount must be greater than zero");
        }

        try {
            return amount.setScale(2, RoundingMode.UNNECESSARY);
        } catch (ArithmeticException ex) {
            throw new InvalidTransactionSplitException("Transaction amount cannot have more than two decimal places");
        }
    }

    private void addSplit(Transaction transaction,
                            User user,
                            BigDecimal shareAmount) {
        TransactionSplit split = new TransactionSplit();
        split.setTransaction(transaction);
        split.setUser(user);
        split.setShareAmount(shareAmount);

        transaction.getSplits().add(split);
    }
}
