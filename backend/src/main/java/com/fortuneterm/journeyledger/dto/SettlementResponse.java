package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import com.fortuneterm.journeyledger.enums.Currency;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class SettlementResponse {

    private Long id;

    private Long fromUserId;
    private String fromUserName;
    private String fromUserEmail;

    private Long toUserId;
    private String toUserName;
    private String toUserEmail;

    private BigDecimal amount;
    private Currency currency;

    private Long createdByUserId;
    private String createdByUserName;

    private LocalDateTime settledAt;
}