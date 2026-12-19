package com.fortuneterm.journeyledger.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import com.fortuneterm.journeyledger.entity.JourneyLoanEntry;

public interface JourneyLoanRepository extends JpaRepository<JourneyLoanEntry, Long> {
    @Query("""
        select e from JourneyLoanEntry e
        join fetch e.lender join fetch e.borrower join fetch e.createdBy
        left join fetch e.respondedBy
        where e.journey.id = :journeyId and (e.lender.id = :userId or e.borrower.id = :userId)
        order by e.id desc
        """)
    List<JourneyLoanEntry> findVisible(Long journeyId, Long userId);

    @Query("""
        select e from JourneyLoanEntry e
        join fetch e.createdBy
        where (e.lender.id = :userId or e.borrower.id = :userId)
          and e.createdBy.id <> :userId
          and e.status = com.fortuneterm.journeyledger.enums.SettlementStatus.PENDING
        order by e.id desc
        """)
    List<JourneyLoanEntry> findPendingForRecipient(Long userId);

    List<JourneyLoanEntry> findByLoanIdOrderByIdAsc(Long loanId);

    Optional<JourneyLoanEntry> findByRequestId(String requestId);
}
