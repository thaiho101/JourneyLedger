package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SplitType;
import com.fortuneterm.journeyledger.enums.TransactionCategory;
import com.fortuneterm.journeyledger.enums.TransactionType;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class CreateTransactionRequest {

    @NotNull
    @PositiveOrZero
    private BigDecimal amount;
    
    private String description;
    
    @NotNull
    private Currency currency;
    
    @NotNull
    private TransactionType type;
    
    @NotNull
    private LocalDateTime transactionDate;

    @NotNull(message = "Category is required")
    private TransactionCategory category;

    private Long paidByUserId;

    private SplitType splitType = SplitType.NONE;

    @Valid 
    private List<TransactionSplitRequest> splits = new ArrayList<>();
}
