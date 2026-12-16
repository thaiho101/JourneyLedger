package com.fortuneterm.journeyledger.entity;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.enums.SettlementStatus;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "journey_settlements")
@Getter
@Setter
public class JourneySettlement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "journey_id", nullable = false)
    private Journey journey;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "from_user_id", nullable = false)
    private User fromUser;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "to_user_id", nullable = false)
    private User toUser;

    @Column(
        name = "amount",
        nullable = false,
        precision = 15,
        scale = 2
    )
    private BigDecimal amount;

    @Enumerated(EnumType.STRING)
    @Column(name = "currency", nullable = false)
    private Currency currency;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", length = 20)
    private SettlementStatus status = SettlementStatus.PENDING;

    @Column(name = "note", length = 500)
    private String note;

    @Column(name = "rejection_reason", length = 500)
    private String rejectionReason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by_user_id", nullable = false)
    private User createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "responded_by_user_id")
    private User respondedBy;

    /*
     * The date/time when the payer says the real-world payment happened.
     * The existing column name is preserved for backward compatibility.
     */
    @Column(name = "settled_at", nullable = false)
    private LocalDateTime settledAt;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @Column(name = "responded_at")
    private LocalDateTime respondedAt;

    @jakarta.persistence.ElementCollection
    @jakarta.persistence.CollectionTable(name = "journey_settlement_debt_path",
            joinColumns = @JoinColumn(name = "settlement_id"))
    @jakarta.persistence.OrderColumn(name = "path_position")
    @Column(name = "user_id", nullable = false)
    private java.util.List<Long> debtPath = new java.util.ArrayList<>();

    @Column(name = "request_id", length = 36)
    private String requestId;

    @PrePersist
    private void applyDefaults() {
        LocalDateTime now = LocalDateTime.now();

        if (status == null) {
            status = SettlementStatus.PENDING;
        }

        if (createdAt == null) {
            createdAt = now;
        }

        if (settledAt == null) {
            settledAt = now;
        }
    }
}
