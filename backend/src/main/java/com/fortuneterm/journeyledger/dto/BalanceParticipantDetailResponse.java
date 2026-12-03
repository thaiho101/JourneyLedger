package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class BalanceParticipantDetailResponse {
    private Long userId;
    private String userName;
    private BigDecimal shareAmount;
}
