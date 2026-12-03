package com.fortuneterm.journeyledger.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fortuneterm.journeyledger.dto.DebtResponse;
import com.fortuneterm.journeyledger.dto.JourneyBalanceResponse;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneySettlement;
import com.fortuneterm.journeyledger.entity.Transaction;
import com.fortuneterm.journeyledger.entity.TransactionSplit;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SettlementStatus;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionType;
import com.fortuneterm.journeyledger.exception.JourneyIdNotFoundException;
import com.fortuneterm.journeyledger.exception.UserNotFoundException;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.JourneySettlementRepository;
import com.fortuneterm.journeyledger.repository.TransactionRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class JourneyBalanceService {

    private final JourneyRepository journeyRepository;
    private final TransactionRepository transactionRepository;
    private final UserRepository userRepository;
    private final JourneyShareService journeyShareService;
    private final JourneySettlementRepository settlementRepository;

    @Transactional(readOnly = true)
    public JourneyBalanceResponse getJourneyBalance(
            Long journeyId,
            Authentication authentication
    ) {
        User currentUser = userRepository
                .findByEmail(authentication.getName())
                .orElseThrow(() ->
                        new UserNotFoundException("User not found"));

        Journey journey = journeyRepository
                .findById(journeyId)
                .orElseThrow(() ->
                        new JourneyIdNotFoundException(
                                "Journey not found"
                        ));

        journeyShareService.validateReadAccess(journey, currentUser);

        Map<Currency, Map<Long, BigDecimal>> balancesByCurrency =
                new EnumMap<>(Currency.class);
        Map<Long, User> usersById = new HashMap<>();

        for (Transaction transaction
                : transactionRepository.findByJourney(journey)) {
            includeTransaction(
                    transaction,
                    balancesByCurrency,
                    usersById
            );
        }

        for (JourneySettlement settlement
                : settlementRepository.findByJourney(journey)) {
            /*
             * Null means a legacy settlement created before statuses
             * existed. Those records were already final, so they remain
             * equivalent to CONFIRMED.
             */
            if (settlement.getStatus() == null
                    || settlement.getStatus()
                            == SettlementStatus.CONFIRMED) {
                includeSettlement(
                        settlement,
                        balancesByCurrency,
                        usersById
                );
            }
        }

        return new JourneyBalanceResponse(
                journey.getId(),
                journey.getJourneyName(),
                createDebts(balancesByCurrency, usersById)
        );
    }

    private void includeTransaction(
            Transaction transaction,
            Map<Currency, Map<Long, BigDecimal>> balancesByCurrency,
            Map<Long, User> usersById
    ) {
        if (transaction.getType() != TransactionType.EXPENSE) {
            return;
        }

        if (transaction.getSplitType() == null
                || transaction.getSplitType() == SplitType.NONE) {
            return;
        }

        User payer = transaction.getPaidBy();

        if (payer == null || transaction.getSplits().isEmpty()) {
            return;
        }

        Currency currency = transaction.getCurrency();
        Map<Long, BigDecimal> balances =
                balancesByCurrency.computeIfAbsent(
                        currency,
                        ignored -> new HashMap<>()
                );

        usersById.put(payer.getId(), payer);
        balances.merge(
                payer.getId(),
                transaction.getAmount(),
                BigDecimal::add
        );

        for (TransactionSplit split : transaction.getSplits()) {
            User participant = split.getUser();
            usersById.put(participant.getId(), participant);
            balances.merge(
                    participant.getId(),
                    split.getShareAmount().negate(),
                    BigDecimal::add
            );
        }
    }

    private void includeSettlement(
            JourneySettlement settlement,
            Map<Currency, Map<Long, BigDecimal>> balancesByCurrency,
            Map<Long, User> usersById
    ) {
        User fromUser = settlement.getFromUser();
        User toUser = settlement.getToUser();
        Currency currency = settlement.getCurrency();

        usersById.put(fromUser.getId(), fromUser);
        usersById.put(toUser.getId(), toUser);

        Map<Long, BigDecimal> balances =
                balancesByCurrency.computeIfAbsent(
                        currency,
                        ignored -> new HashMap<>()
                );

        balances.merge(
                fromUser.getId(),
                settlement.getAmount(),
                BigDecimal::add
        );
        balances.merge(
                toUser.getId(),
                settlement.getAmount().negate(),
                BigDecimal::add
        );
    }

    private List<DebtResponse> createDebts(
            Map<Currency, Map<Long, BigDecimal>> balancesByCurrency,
            Map<Long, User> usersById
    ) {
        List<DebtResponse> debts = new ArrayList<>();

        for (Map.Entry<Currency, Map<Long, BigDecimal>> currencyEntry
                : balancesByCurrency.entrySet()) {
            Currency currency = currencyEntry.getKey();
            List<UserBalance> debtors = new ArrayList<>();
            List<UserBalance> creditors = new ArrayList<>();

            for (Map.Entry<Long, BigDecimal> balanceEntry
                    : currencyEntry.getValue().entrySet()) {
                BigDecimal balance = balanceEntry.getValue();
                User user = usersById.get(balanceEntry.getKey());

                if (balance.compareTo(BigDecimal.ZERO) < 0) {
                    debtors.add(new UserBalance(
                            user,
                            balance.negate()
                    ));
                } else if (balance.compareTo(BigDecimal.ZERO) > 0) {
                    creditors.add(new UserBalance(user, balance));
                }
            }

            Comparator<UserBalance> byUserId =
                    Comparator.comparing(
                            entry -> entry.user().getId()
                    );
            debtors.sort(byUserId);
            creditors.sort(byUserId);
            debts.addAll(matchDebts(debtors, creditors, currency));
        }

        return debts;
    }

    private List<DebtResponse> matchDebts(
            List<UserBalance> debtors,
            List<UserBalance> creditors,
            Currency currency
    ) {
        List<DebtResponse> debts = new ArrayList<>();
        int debtorIndex = 0;
        int creditorIndex = 0;

        while (debtorIndex < debtors.size()
                && creditorIndex < creditors.size()) {
            UserBalance debtor = debtors.get(debtorIndex);
            UserBalance creditor = creditors.get(creditorIndex);
            BigDecimal payment = debtor.amount()
                    .min(creditor.amount());

            debts.add(new DebtResponse(
                    debtor.user().getId(),
                    getFullName(debtor.user()),
                    debtor.user().getEmail(),
                    creditor.user().getId(),
                    getFullName(creditor.user()),
                    creditor.user().getEmail(),
                    payment,
                    currency
            ));

            debtor.setAmount(debtor.amount().subtract(payment));
            creditor.setAmount(
                    creditor.amount().subtract(payment)
            );

            if (debtor.amount().compareTo(BigDecimal.ZERO) == 0) {
                debtorIndex++;
            }

            if (creditor.amount().compareTo(BigDecimal.ZERO) == 0) {
                creditorIndex++;
            }
        }

        return debts;
    }

    private String getFullName(User user) {
        return (
                user.getFirstName()
                + " "
                + user.getLastName()
        ).trim();
    }

    private static final class UserBalance {
        private final User user;
        private BigDecimal amount;

        private UserBalance(User user, BigDecimal amount) {
            this.user = user;
            this.amount = amount;
        }

        private User user() {
            return user;
        }

        private BigDecimal amount() {
            return amount;
        }

        private void setAmount(BigDecimal amount) {
            this.amount = amount;
        }
    }
}
