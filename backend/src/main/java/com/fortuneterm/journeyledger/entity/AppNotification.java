package com.fortuneterm.journeyledger.entity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "app_notifications",
       uniqueConstraints = @UniqueConstraint(columnNames = {"kind", "source_id"}),
       indexes = @Index(columnList = "recipient_id,id"))
@Getter
@Setter
public class AppNotification {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, name = "recipient_id")
    private Long recipientId;
    @Column(nullable = false)
    private Long journeyId;
    @Column(name = "source_id")
    private Long sourceId;
    @Column(name = "transaction_id")
    private Long transactionId;
    @Column(length = 1024)
    private String message;
    @Column(nullable = false)
    private String kind;
    @Column(nullable = false)
    private boolean seen;
    @Column(nullable = false)
    private boolean opened;
}
