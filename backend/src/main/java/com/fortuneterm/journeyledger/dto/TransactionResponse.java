package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import com.fortuneterm.journeyledger.enums.TransactionType;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionCategory;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class TransactionResponse {
    private Long id;
    private BigDecimal amount;
    private String description;
    private Currency currency;
    private TransactionType type;
    private LocalDateTime transactionDate;
    private TransactionCategory category;

    private Long createdByUserId;
    private String createdByName;

    private Long paidByUserId;
    private String paidByName;

    private SplitType splitType;

    private List<TransactionSplitResponse> splits = new ArrayList<>();
}
