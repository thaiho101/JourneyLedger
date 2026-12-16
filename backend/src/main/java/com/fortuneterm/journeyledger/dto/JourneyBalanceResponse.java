package com.fortuneterm.journeyledger.dto;

import java.util.List;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class JourneyBalanceResponse {
    private Long journeyId;
    private String journeyName;
    private List<DebtResponse> debts;
    private List<PaymentOption> directPayments;
    private List<PaymentOption> offsetPayments;

    public JourneyBalanceResponse(Long journeyId, String journeyName, List<DebtResponse> debts) {
        this(journeyId, journeyName, debts, List.of(), List.of());
    }

    public record PaymentOption(Long fromUserId, String fromUserName, Long toUserId,
            String toUserName, java.math.BigDecimal amount,
            com.fortuneterm.journeyledger.enums.Currency currency, List<Long> debtPath,
            List<String> pathNames, java.math.BigDecimal availableAmount) {}
}
