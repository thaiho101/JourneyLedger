package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionCategory;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class BalanceTransactionDetailResponse {
    private Long transactionId;
    private TransactionCategory category;
    private String description;
    private BigDecimal amount;
    private Currency currency;
    private LocalDateTime transactionDate;
    private Long paidByUserId;
    private String paidByUserName;
    private SplitType splitType;
    private List<BalanceParticipantDetailResponse> participants;
}
