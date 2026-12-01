package com.fortuneterm.journeyledger.dto;

import java.util.List;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class JourneyBalanceResponse {
    private Long journeyId;
    private String journeyName;
    private List<DebtResponse> debts;
}
