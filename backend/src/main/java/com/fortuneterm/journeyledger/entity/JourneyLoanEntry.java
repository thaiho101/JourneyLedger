package com.fortuneterm.journeyledger.entity;

import java.math.BigDecimal;
import java.time.Instant;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SettlementStatus;
import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "journey_loan_entries", indexes = {
    @Index(columnList = "journey_id,lender_id"),
    @Index(columnList = "journey_id,borrower_id"),
    @Index(columnList = "loan_id")
})
@Getter
@Setter
public class JourneyLoanEntry {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    @JoinColumn(name = "journey_id")
    private Journey journey;

    // A principal has no parent. Every repayment points to its principal.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "loan_id")
    private JourneyLoanEntry loan;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lender_id")
    private User lender;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "borrower_id")
    private User borrower;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    private User createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    private User respondedBy;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal amount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Currency currency;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private SettlementStatus status = SettlementStatus.PENDING;

    @Column(length = 500)
    private String note;

    @Column(nullable = false)
    private Instant transferredAt;

    @Column(nullable = false)
    private Instant createdAt;

    private Instant respondedAt;

    @Column(nullable = false, length = 36, unique = true)
    private String requestId;
}
