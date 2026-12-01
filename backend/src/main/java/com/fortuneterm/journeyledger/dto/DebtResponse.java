package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;

import com.fortuneterm.journeyledger.enums.Currency;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.Setter;

@Getter
@AllArgsConstructor
public class DebtResponse {
    private Long fromUserId;
    private String fromUserName;
    private  String fromUserEmail;

    private Long toUserId;
    private String toUserName;
    private String toUserEmail;

    private BigDecimal amount;
    private Currency currency;
}
