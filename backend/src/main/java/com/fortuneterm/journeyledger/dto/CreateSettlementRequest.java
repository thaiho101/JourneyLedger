package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import com.fortuneterm.journeyledger.enums.Currency;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class CreateSettlementRequest {

    @NotNull(message = "From-user ID is required")
    private Long fromUserId;

    @NotNull(message = "To-user ID is required")
    private Long toUserId;

    @NotNull(message = "Settlement amount is required")
    @Positive(message = "Settlement amount must be greater than zero")
    private BigDecimal amount;

    @NotNull(message = "Currency is required")
    private Currency currency;

    @PastOrPresent(message = "Payment time cannot be in the future")
    private LocalDateTime settledAt;

    @Size(max = 500, message = "Note cannot exceed 500 characters")
    private String note;
    @Size(max = 3)
    private java.util.List<@NotNull Long> debtPath;

    private java.util.UUID requestId;
}
