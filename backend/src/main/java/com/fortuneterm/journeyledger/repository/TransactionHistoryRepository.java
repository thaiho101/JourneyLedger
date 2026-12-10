package com.fortuneterm.journeyledger.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import com.fortuneterm.journeyledger.entity.TransactionHistory;

public interface TransactionHistoryRepository extends JpaRepository<TransactionHistory, Long> {
    List<TransactionHistory> findTop26ByJourneyIdAndIdLessThanOrderByIdDesc(Long journeyId, Long before);

    List<TransactionHistory> findByJourneyIdAndTransactionIdOrderByIdDesc(Long journeyId, Long transactionId);
}
