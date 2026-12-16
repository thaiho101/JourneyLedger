package com.fortuneterm.journeyledger.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.fortuneterm.journeyledger.entity.JourneySettlement;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.TransactionType;
import com.fortuneterm.journeyledger.entity.Transaction;

final class PairDebts {
    record Edge(Long from, Long to) {}

    private final Map<Currency, Map<Edge, BigDecimal>> currencies = new EnumMap<>(Currency.class);

    void add(Currency currency, Long from, Long to, BigDecimal amount) {
        if (from.equals(to) || amount.signum() == 0) return;
        if (amount.signum() < 0) {
            add(currency, to, from, amount.negate());
            return;
        }
        Map<Edge, BigDecimal> edges = currencies.computeIfAbsent(currency, ignored -> new LinkedHashMap<>());
        Edge reverse = new Edge(to, from);
        BigDecimal remaining = amount.subtract(edges.getOrDefault(reverse, BigDecimal.ZERO));
        edges.remove(reverse);
        if (remaining.signum() < 0) edges.put(reverse, remaining.negate());
        if (remaining.signum() > 0) edges.merge(new Edge(from, to), remaining, BigDecimal::add);
    }

    void include(Transaction transaction) {
        if (transaction.getType() != TransactionType.EXPENSE || transaction.getSplitType() == null
                || !transaction.getSplitType().hasShares() || transaction.getSplits().isEmpty()) return;

        Currency currency = transaction.getCurrency();
        if (transaction.getPaidBy() != null) {
            for (var split : transaction.getSplits()) {
                add(currency, split.getUser().getId(), transaction.getPaidBy().getId(), split.getShareAmount());
            }
            return;
        }

        record Position(Long id, BigDecimal balance) {}
        var positions = transaction.getSplits().stream()
                .map(split -> new Position(split.getUser().getId(),
                        (split.getPaidAmount() == null ? BigDecimal.ZERO : split.getPaidAmount())
                                .subtract(split.getShareAmount())))
                .sorted(Comparator.comparing(Position::id)).toList();
        var creditors = positions.stream().filter(position -> position.balance().signum() > 0).toList();
        int index = 0;
        BigDecimal credit = creditors.isEmpty() ? BigDecimal.ZERO : creditors.get(0).balance();
        for (var position : positions) {
            BigDecimal owed = position.balance().negate();
            while (owed.signum() > 0 && index < creditors.size()) {
                BigDecimal amount = owed.min(credit);
                add(currency, position.id(), creditors.get(index).id(), amount);
                owed = owed.subtract(amount);
                credit = credit.subtract(amount);
                if (credit.signum() == 0 && ++index < creditors.size()) credit = creditors.get(index).balance();
            }
        }
    }

    static List<Long> path(JourneySettlement payment) {
        return payment.getDebtPath().isEmpty()
                ? List.of(payment.getFromUser().getId(), payment.getToUser().getId()) : payment.getDebtPath();
    }

    void include(JourneySettlement payment) {
        List<Long> path = path(payment);
        for (int i = 1; i < path.size(); i++) {
            add(payment.getCurrency(), path.get(i), path.get(i - 1), payment.getAmount());
        }
    }

    Map<Edge, BigDecimal> edges(Currency currency) {
        return currencies.getOrDefault(currency, Map.of());
    }

    BigDecimal available(Currency currency, List<Long> path, List<JourneySettlement> pending) {
        BigDecimal available = null;
        for (int i = 1; i < path.size(); i++) {
            Edge edge = new Edge(path.get(i - 1), path.get(i));
            BigDecimal remaining = edges(currency).getOrDefault(edge, BigDecimal.ZERO);
            for (JourneySettlement payment : pending) {
                if (payment.getCurrency() == currency && usesEdge(path(payment), edge)) {
                    remaining = remaining.subtract(payment.getAmount());
                }
            }
            available = available == null ? remaining : available.min(remaining);
        }
        return available == null ? BigDecimal.ZERO : available.max(BigDecimal.ZERO);
    }

    private static boolean usesEdge(List<Long> path, Edge edge) {
        for (int i = 1; i < path.size(); i++) {
            if (edge.from().equals(path.get(i - 1)) && edge.to().equals(path.get(i))) return true;
        }
        return false;
    }

    List<List<Long>> offsetPaths(Currency currency) {
        List<List<Long>> paths = new ArrayList<>();
        for (Edge incoming : edges(currency).keySet()) {
            for (Edge outgoing : edges(currency).keySet()) {
                if (incoming.to().equals(outgoing.from()) && !incoming.from().equals(outgoing.to())) {
                    paths.add(List.of(incoming.from(), incoming.to(), outgoing.to()));
                }
            }
        }
        return paths;
    }
}
