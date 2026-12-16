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
import com.fortuneterm.journeyledger.dto.BalanceParticipantDetailResponse;
import com.fortuneterm.journeyledger.dto.BalancePaymentDetailResponse;
import com.fortuneterm.journeyledger.dto.BalanceTransactionDetailResponse;
import com.fortuneterm.journeyledger.dto.JourneyBalanceDetailResponse;
import com.fortuneterm.journeyledger.dto.JourneyBalanceResponse;
import com.fortuneterm.journeyledger.dto.JourneyCardBalanceSummaryResponse;
import com.fortuneterm.journeyledger.dto.UserCurrencyBalanceResponse;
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

        PairDebts pairs = new PairDebts();
        for (Transaction transaction
                : transactionRepository.findByJourney(journey)) {
            pairs.include(transaction);
            includeTransaction(
                    transaction,
                    balancesByCurrency,
                    usersById
            );
        }

        List<JourneySettlement> settlements = settlementRepository.findByJourney(journey);
        for (JourneySettlement settlement : settlements) {
            /*
             * Null means a legacy settlement created before statuses
             * existed. Those records were already final, so they remain
             * equivalent to CONFIRMED.
             */
            if (settlement.getStatus() == null
                    || settlement.getStatus()
                            == SettlementStatus.CONFIRMED) {
                pairs.include(settlement);
                includeSettlement(
                        settlement,
                        balancesByCurrency,
                        usersById
                );
            }
        }

        List<JourneySettlement> pending = settlements.stream()
                .filter(payment -> payment.getStatus() == SettlementStatus.PENDING).toList();
        List<JourneyBalanceResponse.PaymentOption> direct = new ArrayList<>();
        List<JourneyBalanceResponse.PaymentOption> offsets = new ArrayList<>();
        for (Currency currency : Currency.values()) {
            pairs.edges(currency).forEach((edge, amount) -> {
                var path = List.of(edge.from(), edge.to());
                direct.add(paymentOption(path, currency, amount, pairs.available(currency, path, pending), usersById));
            });
            for (var path : pairs.offsetPaths(currency)) {
                BigDecimal available = pairs.available(currency, path, pending);
                if (available.signum() > 0) offsets.add(paymentOption(path, currency, available, available, usersById));
            }
        }
        return new JourneyBalanceResponse(journey.getId(), journey.getJourneyName(),
                createDebts(balancesByCurrency, usersById), direct, offsets);
    }

    private JourneyBalanceResponse.PaymentOption paymentOption(List<Long> path, Currency currency,
            BigDecimal amount, BigDecimal available, Map<Long, User> users) {
        List<String> names = path.stream().map(users::get).map(this::getFullName).toList();
        return new JourneyBalanceResponse.PaymentOption(path.get(0), names.get(0),
                path.get(path.size() - 1), names.get(names.size() - 1), amount, currency, path, names, available);
    }

    PairDebts loadPairDebts(Journey journey) {
        PairDebts pairs = new PairDebts();
        transactionRepository.findByJourney(journey).forEach(pairs::include);
        settlementRepository.findByJourney(journey).stream()
                .filter(payment -> payment.getStatus() == null || payment.getStatus() == SettlementStatus.CONFIRMED)
                .forEach(pairs::include);
        return pairs;
    }

    @Transactional(readOnly = true)
    public JourneyCardBalanceSummaryResponse getJourneyCardSummary(
            Journey journey,
            User currentUser
    ) {
        List<Transaction> transactions = transactionRepository.findByJourney(journey);
        List<JourneySettlement> settlements = settlementRepository.findByJourney(journey);
        Map<Currency, Map<Long, BigDecimal>> balancesByCurrency = new EnumMap<>(Currency.class);
        Map<Long, User> usersById = new HashMap<>();

        boolean hasSplitActivity = false;
        for (Transaction transaction : transactions) {
            if (transaction.getType() == TransactionType.EXPENSE
                    && transaction.getSplitType() != null
                    && transaction.getSplitType().hasShares()
                    && !transaction.getSplits().isEmpty()) {
                hasSplitActivity = true;
            }
            includeTransaction(transaction, balancesByCurrency, usersById);
        }

        int awaitingMyConfirmationCount = 0;
        int myPendingPaymentCount = 0;
        Map<Currency, BigDecimal> pendingSentByCurrency = new EnumMap<>(Currency.class);

        for (JourneySettlement settlement : settlements) {
            SettlementStatus status = settlement.getStatus() == null
                    ? SettlementStatus.CONFIRMED
                    : settlement.getStatus();

            if (status == SettlementStatus.CONFIRMED) {
                includeSettlement(settlement, balancesByCurrency, usersById);
            } else if (status == SettlementStatus.PENDING) {
                if (settlement.getToUser().getId().equals(currentUser.getId())) {
                    awaitingMyConfirmationCount++;
                }
                if (settlement.getFromUser().getId().equals(currentUser.getId())) {
                    myPendingPaymentCount++;
                    pendingSentByCurrency.merge(
                            settlement.getCurrency(),
                            settlement.getAmount(),
                            BigDecimal::add
                    );
                }
            }
        }

        Map<Currency, BigDecimal> owedByCurrency = new EnumMap<>(Currency.class);
        Map<Currency, BigDecimal> receivableByCurrency = new EnumMap<>(Currency.class);

        List<DebtResponse> journeyDebts = createDebts(balancesByCurrency, usersById);
        for (DebtResponse debt : journeyDebts) {
            if (debt.getFromUserId().equals(currentUser.getId())) {
                owedByCurrency.merge(debt.getCurrency(), debt.getAmount(), BigDecimal::add);
            }
            if (debt.getToUserId().equals(currentUser.getId())) {
                receivableByCurrency.merge(debt.getCurrency(), debt.getAmount(), BigDecimal::add);
            }
        }

        List<UserCurrencyBalanceResponse> balances = new ArrayList<>();
        for (Currency currency : Currency.values()) {
            BigDecimal owed = owedByCurrency.getOrDefault(currency, BigDecimal.ZERO);
            BigDecimal receivable = receivableByCurrency.getOrDefault(currency, BigDecimal.ZERO);
            BigDecimal pending = pendingSentByCurrency.getOrDefault(currency, BigDecimal.ZERO);

            if (owed.signum() != 0 || receivable.signum() != 0 || pending.signum() != 0) {
                balances.add(new UserCurrencyBalanceResponse(
                        currency, owed, receivable, pending
                ));
            }
        }

        return new JourneyCardBalanceSummaryResponse(
                journey.getId(),
                hasSplitActivity,
                journeyDebts.size(),
                awaitingMyConfirmationCount,
                myPendingPaymentCount,
                balances
        );
    }

    @Transactional(readOnly = true)
    public JourneyBalanceDetailResponse getJourneyBalanceDetails(
            Long journeyId,
            Long fromUserId,
            Long toUserId,
            Currency currency,
            Authentication authentication
    ) {
        return getJourneyBalanceDetails(journeyId, fromUserId, toUserId, currency, authentication, false);
    }

    @Transactional(readOnly = true)
    public JourneyBalanceDetailResponse getJourneyBalanceDetails(Long journeyId, Long fromUserId,
            Long toUserId, Currency currency, Authentication authentication, boolean direct) {
        User currentUser = userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new UserNotFoundException("User not found"));
        Journey journey = journeyRepository.findById(journeyId)
                .orElseThrow(() -> new JourneyIdNotFoundException("Journey not found"));

        journeyShareService.validateReadAccess(journey, currentUser);

        List<Transaction> transactions = transactionRepository.findByJourney(journey);
        List<JourneySettlement> settlements = settlementRepository.findByJourney(journey);
        Map<Currency, Map<Long, BigDecimal>> balancesByCurrency = new EnumMap<>(Currency.class);
        Map<Long, User> usersById = new HashMap<>();

        for (Transaction transaction : transactions) {
            includeTransaction(transaction, balancesByCurrency, usersById);
        }
        for (JourneySettlement settlement : settlements) {
            if (settlement.getStatus() == null
                    || settlement.getStatus() == SettlementStatus.CONFIRMED) {
                includeSettlement(settlement, balancesByCurrency, usersById);
            }
        }

        List<DebtResponse> debts = createDebts(balancesByCurrency, usersById);
        if (direct) {
            PairDebts pairs = new PairDebts();
            transactions.forEach(pairs::include);
            settlements.stream().filter(payment -> payment.getStatus() == null
                    || payment.getStatus() == SettlementStatus.CONFIRMED).forEach(pairs::include);
            BigDecimal amount = pairs.edges(currency).getOrDefault(new PairDebts.Edge(fromUserId, toUserId), BigDecimal.ZERO);
            if (amount.signum() <= 0) throw new IllegalArgumentException("The selected outstanding balance no longer exists");
            User from = usersById.get(fromUserId);
            User to = usersById.get(toUserId);
            debts = List.of(new DebtResponse(fromUserId, getFullName(from), from.getEmail(),
                    toUserId, getFullName(to), to.getEmail(), amount, currency));
        }

        DebtResponse debt = debts.stream()
                .filter(item -> item.getFromUserId().equals(fromUserId)
                        && item.getToUserId().equals(toUserId)
                        && item.getCurrency() == currency)
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException(
                        "The selected outstanding balance no longer exists"
                ));

        List<BalanceTransactionDetailResponse> transactionDetails = transactions.stream()
                .filter(transaction -> affectsSelectedBalance(
                        transaction, fromUserId, toUserId, currency))
                .sorted(Comparator.comparing(Transaction::getTransactionDate).reversed())
                .map(this::toTransactionDetail)
                .toList();

        List<BalancePaymentDetailResponse> paymentDetails = settlements.stream()
                .filter(settlement -> settlement.getCurrency() == currency)
                .filter(settlement -> settlement.getStatus() == null
                        || settlement.getStatus() == SettlementStatus.CONFIRMED)
                .filter(settlement -> involvesEitherUser(settlement, fromUserId, toUserId)
                        || settlement.getDebtPath().contains(fromUserId) || settlement.getDebtPath().contains(toUserId))
                .sorted(Comparator.comparing(
                        JourneySettlement::getSettledAt,
                        Comparator.nullsLast(Comparator.reverseOrder())
                ))
                .map(this::toPaymentDetail)
                .toList();

        return new JourneyBalanceDetailResponse(
                journey.getId(), debt.getFromUserId(), debt.getFromUserName(),
                debt.getToUserId(), debt.getToUserName(), debt.getAmount(),
                debt.getCurrency(), transactionDetails, paymentDetails
        );
    }

    private boolean affectsSelectedBalance(
            Transaction transaction,
            Long fromUserId,
            Long toUserId,
            Currency currency
    ) {
        if (transaction.getType() != TransactionType.EXPENSE
                || transaction.getCurrency() != currency
                || transaction.getSplitType() == null
                || !transaction.getSplitType().hasShares()
                || transaction.getSplits().isEmpty()) {
            return false;
        }
        if (transaction.getPaidBy() != null && isSelectedUser(transaction.getPaidBy().getId(), fromUserId, toUserId)) {
            return true;
        }
        return transaction.getSplits().stream().anyMatch(split ->
                isSelectedUser(split.getUser().getId(), fromUserId, toUserId));
    }

    private boolean involvesEitherUser(
            JourneySettlement settlement,
            Long fromUserId,
            Long toUserId
    ) {
        return isSelectedUser(settlement.getFromUser().getId(), fromUserId, toUserId)
                || isSelectedUser(settlement.getToUser().getId(), fromUserId, toUserId);
    }

    private boolean isSelectedUser(Long userId, Long fromUserId, Long toUserId) {
        return userId.equals(fromUserId) || userId.equals(toUserId);
    }

    private BalanceTransactionDetailResponse toTransactionDetail(Transaction transaction) {
        List<BalanceParticipantDetailResponse> participants = transaction.getSplits().stream()
                .map(split -> new BalanceParticipantDetailResponse(
                        split.getUser().getId(),
                        getFullName(split.getUser()),
                        split.getShareAmount()
                ))
                .toList();

        return new BalanceTransactionDetailResponse(
                transaction.getId(), transaction.getCategory(), transaction.getDescription(),
                transaction.getAmount(), transaction.getCurrency(),
                transaction.getTransactionDate(), transaction.getPaidBy() == null ? null : transaction.getPaidBy().getId(),
                transaction.getPaidBy() == null ? "Multiple payers" : getFullName(transaction.getPaidBy()), transaction.getSplitType(), participants
        );
    }

    private BalancePaymentDetailResponse toPaymentDetail(JourneySettlement settlement) {
        return new BalancePaymentDetailResponse(
                settlement.getId(), settlement.getFromUser().getId(),
                getFullName(settlement.getFromUser()), settlement.getToUser().getId(),
                getFullName(settlement.getToUser()), settlement.getAmount(),
                settlement.getCurrency(), settlement.getNote(),
                settlement.getRespondedAt() != null
                        ? settlement.getRespondedAt()
                        : settlement.getSettledAt()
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
                || !transaction.getSplitType().hasShares()) {
            return;
        }

        User payer = transaction.getPaidBy();

        if (transaction.getSplits().isEmpty()) {
            return;
        }

        Currency currency = transaction.getCurrency();
        Map<Long, BigDecimal> balances =
                balancesByCurrency.computeIfAbsent(
                        currency,
                        ignored -> new HashMap<>()
                );

        if (payer != null) {
            usersById.put(payer.getId(), payer);
            balances.merge(payer.getId(), transaction.getAmount(), BigDecimal::add);
        }

        for (TransactionSplit split : transaction.getSplits()) {
            User participant = split.getUser();
            usersById.put(participant.getId(), participant);
            balances.merge(
                    participant.getId(),
                    (split.getPaidAmount() == null ? BigDecimal.ZERO : split.getPaidAmount())
                            .subtract(split.getShareAmount()),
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
        for (Long userId : settlement.getDebtPath()) {
            if (!usersById.containsKey(userId)) {
                userRepository.findById(userId).ifPresent(user -> usersById.put(userId, user));
            }
        }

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
