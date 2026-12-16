package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.Getter;
import lombok.Setter;

@Getter 
@Setter 
public class TransactionSplitRequest {
    @NotNull(message = "User ID is required")
    private Long userId;

    @Positive(message = "Share amount must be greater than zero")
    private BigDecimal shareAmount;
    @PositiveOrZero
    private BigDecimal paidAmount;
}
