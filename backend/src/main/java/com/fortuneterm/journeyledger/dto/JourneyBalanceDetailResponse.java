package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;
import java.util.List;

import com.fortuneterm.journeyledger.enums.Currency;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class JourneyBalanceDetailResponse {
    private Long journeyId;
    private Long fromUserId;
    private String fromUserName;
    private Long toUserId;
    private String toUserName;
    private BigDecimal outstandingAmount;
    private Currency currency;
    private List<BalanceTransactionDetailResponse> transactions;
    private List<BalancePaymentDetailResponse> confirmedPayments;
}
