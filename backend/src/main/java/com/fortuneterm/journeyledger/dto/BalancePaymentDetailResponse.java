package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import com.fortuneterm.journeyledger.enums.Currency;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class BalancePaymentDetailResponse {
    private Long paymentId;
    private Long fromUserId;
    private String fromUserName;
    private Long toUserId;
    private String toUserName;
    private BigDecimal amount;
    private Currency currency;
    private String note;
    private LocalDateTime confirmedAt;
}
