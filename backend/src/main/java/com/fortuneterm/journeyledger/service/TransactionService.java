package com.fortuneterm.journeyledger.service;

import java.time.Instant;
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
import com.fortuneterm.journeyledger.entity.TransactionHistory;
import com.fortuneterm.journeyledger.entity.TransactionHistory.Action;
import com.fortuneterm.journeyledger.repository.TransactionHistoryRepository;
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
    private final TransactionHistoryRepository historyRepository;

    public TransactionResponse createTransaction(Long id, CreateTransactionRequest req, Authentication authentication) {
        String email = authentication.getName();
        User user = userRepository.findByEmail(email).orElseThrow(() -> new UserNotFoundException("User not found"));

        Journey journey = journeyRepository.lockById(id).orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateEditAccess(journey, user);

        Transaction transaction = new Transaction();
        transaction.setJourney(journey);
        transaction.setCreatedBy(user);
        validateCurrencyAmount(req.getAmount(), req.getCurrency());
        transaction.setAmount(req.getAmount());
        transaction.setDescription(req.getDescription());
        transaction.setCurrency(req.getCurrency());
        transaction.setType(req.getType());
        transaction.setTransactionDate(req.getTransactionDate());
        transaction.setCategory(req.getCategory());

        transactionSplitService.applySplitConfiguration(transaction,
                                                        req.getPaidByUserId(),
                                                        req.getSplitType(),
                                                        req.getSplits(),
                                                        user
        );

        Transaction savedTransaction = transactionRepository.save(transaction);
        recordChange(journey, user, savedTransaction, Action.CREATED, Map.of(), snapshot(savedTransaction));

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
        
        Journey journey = journeyRepository.lockById(journeyId).orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateEditAccess(journey, user);

        Transaction transaction = transactionRepository.findLockedByIdAndJourney(transactionId, journey).orElseThrow(() -> new TransactionNotFoundException("Transaction not found"));
        Map<String, String> before = snapshot(transaction);

        boolean preserveLegacyShares = hasUnchangedLegacyShares(transaction, req);
        if (transaction.getCurrency() != req.getCurrency() || transaction.getAmount().compareTo(req.getAmount()) != 0) {
            validateCurrencyAmount(req.getAmount(), req.getCurrency());
        }
        User fallbackPayer = transaction.getPaidBy() != null ? transaction.getPaidBy() : user;
        transaction.setAmount(req.getAmount());
        transaction.setDescription(req.getDescription());
        transaction.setCurrency(req.getCurrency());
        transaction.setType(req.getType());
        transaction.setTransactionDate(req.getTransactionDate());
        transaction.setCategory(req.getCategory());

        if (!preserveLegacyShares) {
            transactionSplitService.applySplitConfiguration(transaction, req.getPaidByUserId(),
                    req.getSplitType(), req.getSplits(), fallbackPayer);
        }

        Transaction savedTransaction = transactionRepository.save(transaction);
        Map<String, String> after = snapshot(savedTransaction);
        if (!before.equals(after)) {
            recordChange(journey, user, savedTransaction, Action.UPDATED, before, after);
        }

        return toResponse(savedTransaction);
    }

    public void deleteTransaction(Long journeyId, Long transactionId, Authentication authentication) {
        String email = authentication.getName();
        User user = userRepository.findByEmail(email).orElseThrow(() -> new UserNotFoundException("User not found"));
        

        Journey journey = journeyRepository.lockById(journeyId).orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateEditAccess(journey, user);

        Transaction transaction = transactionRepository.findLockedByIdAndJourney(transactionId, journey).orElseThrow(() -> new TransactionNotFoundException("Transaction not found"));

        recordChange(journey, user, transaction, Action.DELETED, snapshot(transaction), Map.of());
        transactionRepository.delete(transaction);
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

    private boolean hasUnchangedLegacyShares(Transaction transaction, UpdateTransactionRequest request) {
        SplitType type = transaction.getSplitType();
        List<TransactionSplitRequest> requested = request.getSplits();
        if (transaction.getCurrency() != Currency.VND || request.getCurrency() != Currency.VND
                || request.getType() != transaction.getType() || request.getSplitType() != type
                || (type != SplitType.EQUAL && type != SplitType.EXACT)
                || transaction.getAmount().compareTo(request.getAmount()) != 0
                || transaction.getPaidBy() == null
                || !transaction.getPaidBy().getId().equals(request.getPaidByUserId())
                || requested == null || requested.size() != transaction.getSplits().size()) {
            return false;
        }

        Map<Long, BigDecimal> shares = new java.util.HashMap<>();
        transaction.getSplits().forEach(split -> shares.put(split.getUser().getId(), split.getShareAmount()));
        if (shares.values().stream().noneMatch(amount -> amount.stripTrailingZeros().scale() > 0)) {
            return false;
        }
        for (TransactionSplitRequest participant : requested) {
            BigDecimal existing = shares.remove(participant.getUserId());
            if (existing == null || (type == SplitType.EXACT
                    && (participant.getShareAmount() == null || existing.compareTo(participant.getShareAmount()) != 0))) {
                return false;
            }
        }
        return shares.isEmpty();
    }

    private void validateCurrencyAmount(BigDecimal amount, Currency currency) {
        if (currency == Currency.VND && amount.stripTrailingZeros().scale() > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a whole amount in VND");
        }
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
        response.setPaidAmount(split.getPaidAmount());

        return response;
    }

    public record History(List<TransactionHistory> entries, String deletionMessage) {}

    @Transactional(readOnly = true)
    public History getHistory(Long journeyId, Long transactionId, Authentication authentication) {
        User user = validateHistoryAccess(journeyId, authentication);
        List<TransactionHistory> entries = historyRepository
                .findByJourneyIdAndTransactionIdOrderByIdDesc(journeyId, transactionId);
        String deletionMessage = entries.isEmpty()
                ? notificationRepository.findFirstByRecipientIdAndJourneyIdAndTransactionIdAndKindOrderByIdDesc(
                        user.getId(), journeyId, transactionId, "TRANSACTION_DELETED")
                        .map(AppNotification::getMessage).orElse(null)
                : null;
        return new History(entries, deletionMessage);
    }

    public record HistoryPage(List<TransactionHistory> entries, Long nextBefore) {}

    @Transactional(readOnly = true)
    public HistoryPage getJourneyHistory(Long journeyId, Long before, Authentication authentication) {
        validateHistoryAccess(journeyId, authentication);
        List<TransactionHistory> entries = historyRepository.findTop26ByJourneyIdAndIdLessThanOrderByIdDesc(
                journeyId, before == null ? Long.MAX_VALUE : before);
        if (entries.size() <= 25) return new HistoryPage(entries, null);
        return new HistoryPage(entries.subList(0, 25), entries.get(24).getId());
    }

    private User validateHistoryAccess(Long journeyId, Authentication authentication) {
        User user = userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new UserNotFoundException("User not found"));
        Journey journey = journeyRepository.findById(journeyId)
                .orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));
        journeyShareService.validateReadAccess(journey, user);
        return user;
    }

    private Map<String, String> snapshot(Transaction transaction) {
        Map<String, String> values = new LinkedHashMap<>();
        values.put("Description", transaction.getDescription() == null ? "" : transaction.getDescription());
        values.put("Amount", transaction.getAmount().stripTrailingZeros().toPlainString());
        values.put("Currency", transaction.getCurrency().name());
        values.put("Type", transaction.getType().name());
        values.put("Date", transaction.getTransactionDate().toString());
        values.put("Category", transaction.getCategory().name());
        User payer = transaction.getPaidBy();
        values.put("Paid by", payer == null ? "" : getFullName(payer) + " (#" + payer.getId() + ")");
        values.put("Split method", (transaction.getSplitType() == null ? SplitType.NONE : transaction.getSplitType()).name());
        values.put("Split amounts", transaction.getSplits().stream()
                .sorted(java.util.Comparator.comparing(split -> split.getUser().getId()))
                .map(split -> getFullName(split.getUser()) + " (#" + split.getUser().getId() + "): "
                        + split.getShareAmount().stripTrailingZeros().toPlainString()
                        + (split.getPaidAmount() == null ? "" : " (paid "
                                + split.getPaidAmount().stripTrailingZeros().toPlainString() + ")"))
                .collect(Collectors.joining(", ")));
        return values;
    }

    private void recordChange(Journey journey, User actor, Transaction transaction, Action action,
                              Map<String, String> before, Map<String, String> after) {
        TransactionHistory entry = new TransactionHistory();
        entry.setJourneyId(journey.getId());
        entry.setTransactionId(transaction.getId());
        entry.setActorId(actor.getId());
        entry.setActorName(getFullName(actor));
        entry.setOccurredAt(Instant.now());
        entry.setAction(action);
        entry.setPreviousValues(before);
        entry.setCurrentValues(after);
        historyRepository.save(entry);

        String verb = action == Action.CREATED ? "added" : action.name().toLowerCase(java.util.Locale.ROOT);
        notifyMembers(journey, actor, transaction, "TRANSACTION_" + action.name(), verb, before, after);
    }

    private void notifyMembers(Journey journey, User actor, Transaction transaction, String kind,
                               String action, Map<String, String> before, Map<String, String> after) {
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
        String notificationMessage = getFullName(actor) + " " + action + " " + label
                + " · " + transaction.getCurrency() + " " + transaction.getAmount().toPlainString()
                + (before.isEmpty() || after.isEmpty() ? "" : " · "
                        + after.keySet().stream().filter(key -> !after.get(key).equals(before.get(key)))
                                .collect(Collectors.joining(", ")));
        List<AppNotification> events = recipients.keySet().stream().map(recipientId -> {
            AppNotification event = new AppNotification();
            event.setRecipientId(recipientId);
            event.setJourneyId(journey.getId());
            event.setTransactionId(transaction.getId());
            event.setTransactionType(transaction.getType());
            event.setMessage(notificationMessage);
            event.setKind(kind);
            return event;
        }).toList();
        notificationRepository.saveAll(events);
    }

    private String getFullName(User user) {
        return (user.getFirstName() + " " + user.getLastName()).trim();
    }
}
