package com.fortuneterm.journeyledger.dto;

import java.util.List;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class JourneyCardBalanceSummaryResponse {
    private Long journeyId;
    private boolean hasSplitActivity;
    private int unsettledBalanceCount;
    private int awaitingMyConfirmationCount;
    private int myPendingPaymentCount;
    private List<UserCurrencyBalanceResponse> balances;
}
