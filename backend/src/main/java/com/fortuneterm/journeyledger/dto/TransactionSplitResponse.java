package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;

import lombok.Getter;
import lombok.Setter;

@Getter 
@Setter 
public class TransactionSplitResponse {
    private Long userId;
    private String firstName;
    private String lastName;
    private String email;
    private BigDecimal shareAmount;
    private BigDecimal paidAmount;
}
