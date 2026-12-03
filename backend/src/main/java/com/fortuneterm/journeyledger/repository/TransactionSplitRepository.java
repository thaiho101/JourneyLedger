package com.fortuneterm.journeyledger.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.fortuneterm.journeyledger.entity.TransactionSplit;

public interface TransactionSplitRepository extends JpaRepository<TransactionSplit, Long> {
   List<TransactionSplit> findByTransaction_Id(Long transactionId);

   List<TransactionSplit> findByTransaction_Journey_Id(Long journeyId);
}
