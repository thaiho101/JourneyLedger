package com.fortuneterm.journeyledger.service;

import java.util.List;

import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

import com.fortuneterm.journeyledger.dto.CategorySummaryResponse;
import com.fortuneterm.journeyledger.dto.CreateTransactionRequest;
import com.fortuneterm.journeyledger.dto.TransactionResponse;
import com.fortuneterm.journeyledger.dto.TransactionSplitResponse;
import com.fortuneterm.journeyledger.dto.UpdateTransactionRequest;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.Transaction;
import com.fortuneterm.journeyledger.entity.TransactionSplit;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionCategory;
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

        transactionSplitService.applySplitConfiguration(transaction,
                                                        req.getPaidByUserId(),
                                                        req.getSplitType(),
                                                        req.getSplits(),
                                                        user
        );

        Transaction savedTransaction = transactionRepository.save(transaction);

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

        transaction.setAmount(req.getAmount());
        transaction.setDescription(req.getDescription());
        transaction.setCurrency(req.getCurrency());
        transaction.setType(req.getType());
        transaction.setTransactionDate(req.getTransactionDate());
        transaction.setCategory(req.getCategory());

        transactionSplitService.applySplitConfiguration(
                                                        transaction,
                                                        req.getPaidByUserId(),
                                                        req.getSplitType(),
                                                        req.getSplits(),
                                                        user
        );

        Transaction savedTransaction = transactionRepository.save(transaction);

        return toResponse(savedTransaction);
    }

    public void deleteTransaction(Long journeyId, Long transactionId, Authentication authentication) {
        String email = authentication.getName();
        User user = userRepository.findByEmail(email).orElseThrow(() -> new UserNotFoundException("User not found"));
        

        Journey journey = journeyRepository.findById(journeyId).orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateEditAccess(journey, user);

        Transaction transaction = transactionRepository.findByIdAndJourney(transactionId, journey).orElseThrow(() -> new TransactionNotFoundException("Transaction not found"));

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

    private String getFullName(User user) {
        return (user.getFirstName() + " " + user.getLastName()).trim();
    }
}
