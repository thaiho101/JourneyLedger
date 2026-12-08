package com.fortuneterm.journeyledger.service;

import java.util.List;
import java.util.Map;
import java.util.LinkedHashMap;
import java.util.stream.Collectors;

import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import com.fortuneterm.journeyledger.dto.CategorySummaryResponse;
import com.fortuneterm.journeyledger.dto.CreateTransactionRequest;
import com.fortuneterm.journeyledger.dto.TransactionResponse;
import com.fortuneterm.journeyledger.dto.TransactionSplitResponse;
import com.fortuneterm.journeyledger.dto.TransactionSplitRequest;
import com.fortuneterm.journeyledger.dto.UpdateTransactionRequest;
import com.fortuneterm.journeyledger.entity.AppNotification;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.JourneyPermission;
import com.fortuneterm.journeyledger.repository.AppNotificationRepository;
import com.fortuneterm.journeyledger.repository.JourneyShareRepository;
import com.fortuneterm.journeyledger.entity.Transaction;
import com.fortuneterm.journeyledger.entity.TransactionSplit;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionCategory;
import com.fortuneterm.journeyledger.enums.TransactionType;
import com.fortuneterm.journeyledger.exception.JourneyIdNotFoundException;
import com.fortuneterm.journeyledger.exception.TransactionNotFoundException;
import com.fortuneterm.journeyledger.exception.UserNotFoundException;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.TransactionRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

import lombok.RequiredArgsConstructor;

import java.math.BigDecimal;
import java.math.RoundingMode;

import org.springframework.transaction.annotation.Transactional; //Avoid error while reading LAZY relationship as splits

@Service
@RequiredArgsConstructor
@Transactional 
public class TransactionService {
    private final UserRepository userRepository;
    private final JourneyRepository journeyRepository;
    private final TransactionRepository transactionRepository;
    private final JourneyShareService journeyShareService;
    private final TransactionSplitService transactionSplitService;
    private final JourneyShareRepository journeyShareRepository;
    private final AppNotificationRepository notificationRepository;

    public TransactionResponse createTransaction(Long id, CreateTransactionRequest req, Authentication authentication) {
        String email = authentication.getName();
        User user = userRepository.findByEmail(email).orElseThrow(() -> new UserNotFoundException("User not found"));

        Journey journey = journeyRepository.findById(id).orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateEditAccess(journey, user);

        Transaction transaction = new Transaction();
        transaction.setJourney(journey);
        transaction.setCreatedBy(user);
        transaction.setAmount(req.getAmount());
        transaction.setDescription(req.getDescription());
        transaction.setCurrency(req.getCurrency());
        transaction.setType(req.getType());
        transaction.setTransactionDate(req.getTransactionDate());
        transaction.setCategory(req.getCategory());

        applySplitConfiguration(transaction,
                                                        req.getPaidByUserId(),
                                                        req.getSplitType(),
                                                        req.getSplits(),
                                                        user
        );

        Transaction savedTransaction = transactionRepository.save(transaction);
        notifyMembers(journey, user, savedTransaction, "TRANSACTION_CREATED", "added", null);

        return toResponse(savedTransaction);
    }

    public List<TransactionResponse> getTransactionByJourney(Long id, Authentication authentication) {
        String email = authentication.getName();
        User user = userRepository.findByEmail(email).orElseThrow(() -> new UserNotFoundException("User not found"));
        
        Journey journey = journeyRepository.findById(id).orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateReadAccess(journey, user);

        List<Transaction> transactions = transactionRepository.findByJourney(journey);

        return transactions.stream().map(this::toResponse).toList();
    }

    public TransactionResponse getTransactionById(Long journeyId, Long transactionId, Authentication authentication) {
        String email = authentication.getName();
        User user = userRepository.findByEmail(email).orElseThrow(() -> new UserNotFoundException("User not found"));

        Journey journey = journeyRepository.findById(journeyId).orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateReadAccess(journey, user);

        Transaction transaction = transactionRepository.findByIdAndJourney(transactionId, journey).orElseThrow(() -> new TransactionNotFoundException("Transaction not found"));

        return toResponse(transaction);
    }

    public TransactionResponse updateTransaction(Long journeyId, Long transactionId, Authentication authentication, UpdateTransactionRequest req) {
        String email = authentication.getName();
        User user = userRepository.findByEmail(email).orElseThrow(() -> new UserNotFoundException("User not found"));
        
        Journey journey = journeyRepository.findById(journeyId).orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateEditAccess(journey, user);

        Transaction transaction = transactionRepository.findByIdAndJourney(transactionId, journey).orElseThrow(() -> new TransactionNotFoundException("Transaction not found"));
        FinancialDetails before = financialDetails(transaction);

        transaction.setAmount(req.getAmount());
        transaction.setDescription(req.getDescription());
        transaction.setCurrency(req.getCurrency());
        transaction.setType(req.getType());
        transaction.setTransactionDate(req.getTransactionDate());
        transaction.setCategory(req.getCategory());

        applySplitConfiguration(
                                                        transaction,
                                                        req.getPaidByUserId(),
                                                        req.getSplitType(),
                                                        req.getSplits(),
                                                        user
        );

        Transaction savedTransaction = transactionRepository.save(transaction);
        if (!before.equals(financialDetails(savedTransaction))) {
            notifyMembers(journey, user, savedTransaction, "TRANSACTION_UPDATED", "updated", before);
        }

        return toResponse(savedTransaction);
    }

    public void deleteTransaction(Long journeyId, Long transactionId, Authentication authentication) {
        String email = authentication.getName();
        User user = userRepository.findByEmail(email).orElseThrow(() -> new UserNotFoundException("User not found"));
        

        Journey journey = journeyRepository.findById(journeyId).orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateEditAccess(journey, user);

        Transaction transaction = transactionRepository.findByIdAndJourney(transactionId, journey).orElseThrow(() -> new TransactionNotFoundException("Transaction not found"));

        transactionRepository.delete(transaction);
        notifyMembers(journey, user, transaction, "TRANSACTION_DELETED", "deleted", null);
    }

    public List<CategorySummaryResponse> getCategorySummary(Long journeyId, Authentication authentication) {
        String email = authentication.getName();
        User user = userRepository.findByEmail(email).orElseThrow(() -> new UserNotFoundException("User not found"));     

        Journey journey = journeyRepository.findById(journeyId).orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateReadAccess(journey, user);

        List<Object[]> results = transactionRepository.findExpenseSummaryByCategory(journeyId);

        BigDecimal totalExpense = results.stream().map(row -> (BigDecimal) row[1]).reduce(BigDecimal.ZERO, BigDecimal::add);

        if (totalExpense.compareTo(BigDecimal.ZERO) == 0) {
            return List.of();
        }

        return results.stream()
                .map(row -> {
                    TransactionCategory category = (TransactionCategory) row[0];
                    BigDecimal categoryTotal = (BigDecimal) row[1];

                    double percentage = categoryTotal
                    .multiply(BigDecimal.valueOf(100))
                    .divide(totalExpense, 2, RoundingMode.HALF_UP)
                    .doubleValue();

                    return new CategorySummaryResponse(category, categoryTotal, percentage);
                }).toList();
    }

    private void applySplitConfiguration(Transaction transaction, Long payerId,
                                         SplitType splitType, List<TransactionSplitRequest> splits, User actor) {
        if (splitType != SplitType.TREAT) {
            transactionSplitService.applySplitConfiguration(transaction, payerId, splitType, splits, actor);
            return;
        }

        if (transaction.getType() != TransactionType.EXPENSE || payerId == null
                || (splits != null && !splits.isEmpty())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Treat the group requires an expense and a payer, with no individual shares");
        }

        Journey journey = transaction.getJourney();
        User payer = userRepository.findById(payerId)
                .orElseThrow(() -> new UserNotFoundException("Payer not found"));
        journeyShareService.validateReadAccess(journey, payer);
        transactionSplitService.applySplitConfiguration(transaction, null, SplitType.NONE, List.of(), actor);
        transaction.setPaidBy(payer);
        transaction.setSplitType(SplitType.TREAT);
    }

    private TransactionResponse toResponse(Transaction transaction) {
        TransactionResponse response = new TransactionResponse();

        response.setId(transaction.getId());
        response.setAmount(transaction.getAmount());
        response.setDescription(transaction.getDescription());
        response.setCurrency(transaction.getCurrency());
        response.setType(transaction.getType());
        response.setTransactionDate(transaction.getTransactionDate());
        response.setCategory(transaction.getCategory());

        User createdBy = transaction.getCreatedBy();

        if (createdBy != null) {
            response.setCreatedByUserId(createdBy.getId());
            response.setCreatedByName(getFullName(createdBy));
        }

        User paidBy = transaction.getPaidBy();

        if (paidBy != null) {
            response.setPaidByUserId(paidBy.getId());
            response.setPaidByName(getFullName(paidBy));
        }

        response.setSplitType(transaction.getSplitType() == null ? SplitType.NONE : transaction.getSplitType());

        List<TransactionSplitResponse> splitResponses = transaction.getSplits().stream().map(this::toSplitResponse).toList();

        response.setSplits(splitResponses);

        return response;
    }

    private TransactionSplitResponse toSplitResponse(TransactionSplit split) {
        TransactionSplitResponse response = new TransactionSplitResponse();

        User user = split.getUser();

        response.setUserId(user.getId());
        response.setFirstName(user.getFirstName());
        response.setLastName(user.getLastName());
        response.setEmail(user.getEmail());
        response.setShareAmount(split.getShareAmount());

        return response;
    }

    private record FinancialDetails(BigDecimal amount, Currency currency, Long payerId,
                                    SplitType splitType, Map<Long, BigDecimal> shares) {}

    private FinancialDetails financialDetails(Transaction transaction) {
        Map<Long, BigDecimal> shares = transaction.getSplits().stream().collect(Collectors.toMap(
                split -> split.getUser().getId(),
                split -> split.getShareAmount().stripTrailingZeros()));
        User payer = transaction.getPaidBy();
        return new FinancialDetails(transaction.getAmount().stripTrailingZeros(), transaction.getCurrency(),
                payer == null ? null : payer.getId(),
                transaction.getSplitType() == null ? SplitType.NONE : transaction.getSplitType(), shares);
    }

    private void notifyMembers(Journey journey, User actor, Transaction transaction, String kind,
                               String action, FinancialDetails before) {
        Map<Long, User> recipients = new LinkedHashMap<>();
        User owner = journey.getUser();
        recipients.put(owner.getId(), owner);
        journeyShareRepository.findByJourney(journey).forEach(share -> {
            if (share.getPermission() == JourneyPermission.READ || share.getPermission() == JourneyPermission.EDIT) {
                recipients.put(share.getUser().getId(), share.getUser());
            }
        });
        recipients.remove(actor.getId());
        if (recipients.isEmpty()) return;

        String description = transaction.getDescription();
        String label = description == null || description.isBlank() ? "a transaction" : description;
        String amount = formatAmount(transaction.getAmount(), transaction.getCurrency());
        String message = getFullName(actor) + " " + action + " " + label;
        if (before != null && (before.amount().compareTo(transaction.getAmount()) != 0
                || before.currency() != transaction.getCurrency())) {
            message += " from " + formatAmount(before.amount(), before.currency()) + " to " + amount;
        } else {
            message += " · " + amount;
        }
        String notificationMessage = message;
        List<AppNotification> events = recipients.keySet().stream().map(recipientId -> {
            AppNotification event = new AppNotification();
            event.setRecipientId(recipientId);
            event.setJourneyId(journey.getId());
            event.setTransactionId(transaction.getId());
            event.setMessage(notificationMessage);
            event.setKind(kind);
            return event;
        }).toList();
        notificationRepository.saveAll(events);
    }

    private String formatAmount(BigDecimal amount, Currency currency) {
        return currency + " " + amount.toPlainString();
    }

    private String getFullName(User user) {
        return (user.getFirstName() + " " + user.getLastName()).trim();
    }
}
