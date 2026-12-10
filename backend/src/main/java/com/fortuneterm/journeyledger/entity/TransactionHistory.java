package com.fortuneterm.journeyledger.entity;

import java.time.Instant;
import java.util.Map;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "transaction_history", indexes = @Index(columnList = "journey_id,transaction_id,id"))
@Getter
@Setter
public class TransactionHistory {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "journey_id", nullable = false)
    private Long journeyId;

    @Column(name = "transaction_id", nullable = false)
    private Long transactionId;

    @Column(nullable = false)
    private Long actorId;

    @Column(nullable = false)
    private String actorName;

    @Column(nullable = false)
    private Instant occurredAt;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Action action;

    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, String> previousValues;

    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, String> currentValues;

    public enum Action { CREATED, UPDATED, DELETED }
}
