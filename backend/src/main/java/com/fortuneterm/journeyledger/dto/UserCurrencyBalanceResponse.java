package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;

import com.fortuneterm.journeyledger.enums.Currency;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class UserCurrencyBalanceResponse {
    private Currency currency;
    private BigDecimal amountOwed;
    private BigDecimal amountReceivable;
    private BigDecimal pendingSentAmount;
}
