package com.fortuneterm.journeyledger.service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.fortuneterm.journeyledger.dto.CreateJourneyRequest;
import com.fortuneterm.journeyledger.dto.JourneyCardBalanceSummaryResponse;
import com.fortuneterm.journeyledger.dto.JourneyResponse;
import com.fortuneterm.journeyledger.dto.JourneySummaryResponse;
import com.fortuneterm.journeyledger.dto.UpdateJourneyRequest;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneyShare;
import com.fortuneterm.journeyledger.entity.Transaction;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.TransactionType;
import com.fortuneterm.journeyledger.exception.JourneyIdNotFoundException;
import com.fortuneterm.journeyledger.exception.UserNotFoundException;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.JourneyShareRepository;
import com.fortuneterm.journeyledger.repository.TransactionRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class JourneyService {

    private final JourneyRepository journeyRepository;
    private final UserRepository userRepository;
    private final TransactionRepository transactionRepository;
    private final JourneyShareService journeyShareService;
    private final JourneyShareRepository journeyShareRepository;
    private final JourneyBalanceService journeyBalanceService;

    public Journey createJourney(
            CreateJourneyRequest req,
            Authentication authentication
    ) {
        validateJourneyDates(req.getFromDate(), req.getToDate());

        User user = getCurrentUser(authentication);

        Journey journey = new Journey();
        journey.setUser(user);
        journey.setJourneyName(req.getJourneyName());
        journey.setOriginCountry(req.getOriginCountry());
        journey.setDestinationCountry(req.getDestinationCountry());
        journey.setFromDate(req.getFromDate());
        journey.setToDate(req.getToDate());
        journey.setDefaultCurrency(req.getDefaultCurrency());

        return journeyRepository.save(journey);
    }

    @Transactional(readOnly = true)
    public List<JourneyResponse> getMyJourneys(
            Authentication authentication
    ) {
        User user = getCurrentUser(authentication);
        List<JourneyResponse> responses = new ArrayList<>();

        for (Journey journey : journeyRepository.findByUser(user)) {
            JourneyResponse response = toResponse(journey);

            response.setShared(
                    journeyShareRepository.existsByJourney(journey)
            );

            response.setSharedUserCount(
                    Math.toIntExact(
                            journeyShareRepository.countByJourney(journey)
                    )
            );

            responses.add(response);
        }

        return responses;
    }

    @Transactional(readOnly = true)
    public List<JourneyCardBalanceSummaryResponse> getJourneyBalanceSummaries(
            Authentication authentication
    ) {
        User user = getCurrentUser(authentication);
        Map<Long, Journey> accessibleJourneys = new LinkedHashMap<>();

        for (Journey journey : journeyRepository.findByUser(user)) {
            accessibleJourneys.put(journey.getId(), journey);
        }

        for (JourneyShare share : journeyShareRepository.findByUser(user)) {
            Journey sharedJourney = share.getJourney();

            accessibleJourneys.putIfAbsent(
                    sharedJourney.getId(),
                    sharedJourney
            );
        }

        return accessibleJourneys.values()
                .stream()
                .map(journey ->
                        journeyBalanceService.getJourneyCardSummary(
                                journey,
                                user
                        )
                )
                .toList();
    }

    @Transactional(readOnly = true)
    public JourneyResponse getJourneyById(
            Long journeyId,
            Authentication authentication
    ) {
        User user = getCurrentUser(authentication);
        Journey journey = getJourney(journeyId);

        journeyShareService.validateReadAccess(journey, user);

        return toResponse(journey);
    }

    public JourneyResponse updateJourney(
            Long journeyId,
            Authentication authentication,
            UpdateJourneyRequest req
    ) {
        validateJourneyDates(req.getFromDate(), req.getToDate());

        User user = getCurrentUser(authentication);
        Journey journey = getJourney(journeyId);

        journeyShareService.validateOwnerAccess(journey, user);

        journey.setJourneyName(req.getJourneyName());
        journey.setOriginCountry(req.getOriginCountry());
        journey.setDestinationCountry(req.getDestinationCountry());
        journey.setFromDate(req.getFromDate());
        journey.setToDate(req.getToDate());
        journey.setDefaultCurrency(req.getDefaultCurrency());

        Journey savedJourney = journeyRepository.save(journey);

        return toResponse(savedJourney);
    }

    public void deleteJourney(
            Long journeyId,
            Authentication authentication
    ) {
        User user = getCurrentUser(authentication);
        Journey journey = getJourney(journeyId);

        journeyShareService.validateOwnerAccess(journey, user);

        journeyRepository.delete(journey);
    }

    @Transactional(readOnly = true)
    public JourneySummaryResponse getJourneySummary(
            Long journeyId,
            Authentication authentication
    ) {
        User user = getCurrentUser(authentication);
        Journey journey = getJourney(journeyId);

        journeyShareService.validateReadAccess(journey, user);

        BigDecimal totalDeposit = BigDecimal.ZERO;
        BigDecimal totalExpense = BigDecimal.ZERO;

        for (Transaction transaction :
                transactionRepository.findByJourney(journey)) {

            if (transaction.getType() == TransactionType.DEPOSIT) {
                totalDeposit = totalDeposit.add(
                        transaction.getAmount()
                );
            } else if (transaction.getType() == TransactionType.EXPENSE) {
                totalExpense = totalExpense.add(
                        transaction.getAmount()
                );
            }
        }

        JourneySummaryResponse response = new JourneySummaryResponse();
        response.setTotalDeposit(totalDeposit);
        response.setTotalExpense(totalExpense);
        response.setBalance(totalDeposit.subtract(totalExpense));

        return response;
    }

    private JourneyResponse toResponse(Journey journey) {
        JourneyResponse response = new JourneyResponse();

        response.setId(journey.getId());
        response.setJourneyName(journey.getJourneyName());
        response.setOriginCountry(journey.getOriginCountry());
        response.setDestinationCountry(journey.getDestinationCountry());
        response.setFromDate(journey.getFromDate());
        response.setToDate(journey.getToDate());
        response.setDefaultCurrency(journey.getDefaultCurrency());

        return response;
    }

    private User getCurrentUser(Authentication authentication) {
        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(
                        () -> new UserNotFoundException("User not found")
                );
    }

    private Journey getJourney(Long journeyId) {
        return journeyRepository.findById(journeyId)
                .orElseThrow(
                        () -> new JourneyIdNotFoundException(
                                "Journey not found"
                        )
                );
    }

    private void validateJourneyDates(
            LocalDate fromDate,
            LocalDate toDate
    ) {
        if (
                fromDate != null
                && toDate != null
                && toDate.isBefore(fromDate)
        ) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "End date must be on or after start date"
            );
        }
    }
}