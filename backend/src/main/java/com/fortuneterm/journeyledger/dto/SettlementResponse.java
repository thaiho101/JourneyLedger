package com.fortuneterm.journeyledger.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SettlementStatus;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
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
    private SettlementStatus status;

    private String note;
    private String rejectionReason;

    private Long createdByUserId;
    private String createdByUserName;

    private Long respondedByUserId;
    private String respondedByUserName;

    private LocalDateTime settledAt;
    private LocalDateTime createdAt;
    private LocalDateTime respondedAt;

    private BigDecimal outstandingBeforeConfirmation;
    private BigDecimal remainingAfterConfirmation;

    /*
     * Temporary compatibility constructor for the existing service.
     * It can be removed after JourneySettlementService is upgraded.
     */
    public SettlementResponse(
            Long id,
            Long fromUserId,
            String fromUserName,
            String fromUserEmail,
            Long toUserId,
            String toUserName,
            String toUserEmail,
            BigDecimal amount,
            Currency currency,
            Long createdByUserId,
            String createdByUserName,
            LocalDateTime settledAt
    ) {
        this.id = id;
        this.fromUserId = fromUserId;
        this.fromUserName = fromUserName;
        this.fromUserEmail = fromUserEmail;
        this.toUserId = toUserId;
        this.toUserName = toUserName;
        this.toUserEmail = toUserEmail;
        this.amount = amount;
        this.currency = currency;
        this.status = SettlementStatus.PENDING;
        this.createdByUserId = createdByUserId;
        this.createdByUserName = createdByUserName;
        this.settledAt = settledAt;
    }
    private java.util.List<Long> debtPath;
}
