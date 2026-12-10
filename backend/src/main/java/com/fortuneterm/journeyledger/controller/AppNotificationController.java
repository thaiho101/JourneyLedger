package com.fortuneterm.journeyledger.controller;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import com.fortuneterm.journeyledger.entity.*;
import com.fortuneterm.journeyledger.enums.*;
import com.fortuneterm.journeyledger.repository.*;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
public class AppNotificationController {
    private final AppNotificationRepository notifications;
    private final JourneyRepository journeys;
    private final JourneyShareRepository shares;
    private final JourneySettlementRepository settlements;
    private final UserRepository users;

    public record Item(Long notificationId, Long journeyId, String journeyName,
                       String actor, Long paymentId, BigDecimal amount,
                       Currency currency, boolean read, String kind,
                       Long transactionId, String message, TransactionType transactionType) {}
    public record Inbox(int newCount, List<Item> actions, List<Item> updates) {}

    @GetMapping
    @Transactional(readOnly = true)
    public Inbox inbox(Authentication authentication) {
        User user = currentUser(authentication);
        Map<Long, Journey> accessible = new HashMap<>();
        journeys.findByUser(user).forEach(journey -> accessible.put(journey.getId(), journey));
        Map<Long, Long> shareIds = new HashMap<>();
        for (JourneyShare share : shares.findByUser(user)) {
            if (share.getPermission() == JourneyPermission.READ || share.getPermission() == JourneyPermission.EDIT) {
                accessible.put(share.getJourney().getId(), share.getJourney());
                shareIds.put(share.getJourney().getId(), share.getId());
            }
        }
        List<AppNotification> events = notifications.findByRecipientIdOrderByIdDesc(user.getId());
        Map<Long, AppNotification> paymentEvents = new HashMap<>();
        Map<Long, JourneySettlement> outcomes = new HashMap<>();
        List<Long> outcomeIds = events.stream()
                .filter(event -> accessible.containsKey(event.getJourneyId()))
                .filter(event -> event.getKind().startsWith("PAYMENT_"))
                .map(AppNotification::getSourceId).distinct().toList();
        settlements.findAllById(outcomeIds).forEach(payment -> outcomes.put(payment.getId(), payment));
        List<Item> updates = new ArrayList<>();
        int newCount = 0;
        for (AppNotification event : events) {
            Journey journey = accessible.get(event.getJourneyId());
            if (journey == null) continue;
            if ("PAYMENT".equals(event.getKind())) {
                paymentEvents.put(event.getSourceId(), event);
            } else if ("SHARE".equals(event.getKind())
                    && event.getSourceId().equals(shareIds.get(journey.getId()))) {
                updates.add(new Item(event.getId(), journey.getId(), journey.getJourneyName(),
                        name(journey.getUser()), null, null, null, event.isOpened(), event.getKind(), null, event.getMessage(), null));
                if (!event.isSeen()) newCount++;
            } else if (event.getKind().startsWith("PAYMENT_")) {
                JourneySettlement payment = outcomes.get(event.getSourceId());
                if (payment == null || !journey.getId().equals(payment.getJourney().getId())) continue;
                User actor = "PAYMENT_CANCELLED".equals(event.getKind())
                        ? payment.getFromUser() : payment.getToUser();
                updates.add(new Item(event.getId(), journey.getId(), journey.getJourneyName(),
                        name(actor), payment.getId(), payment.getAmount(), payment.getCurrency(),
                        event.isOpened(), event.getKind(), null, null, null));
                if (!event.isSeen()) newCount++;
            } else if (event.getKind().startsWith("TRANSACTION_") || event.getKind().startsWith("SHARE_")) {
                updates.add(new Item(event.getId(), journey.getId(), journey.getJourneyName(),
                        null, null, null, null, event.isOpened(), event.getKind(),
                        event.getTransactionId(), event.getMessage(), event.getTransactionType()));
                if (!event.isSeen()) newCount++;
            }
        }
        List<Item> actions = new ArrayList<>();
        for (JourneySettlement payment : settlements.findByToUserAndStatusOrderByIdDesc(user, SettlementStatus.PENDING)) {
            Journey journey = accessible.get(payment.getJourney().getId());
            if (journey == null) continue;
            AppNotification event = paymentEvents.get(payment.getId());
            actions.add(new Item(event == null ? null : event.getId(), journey.getId(), journey.getJourneyName(),
                    name(payment.getFromUser()), payment.getId(), payment.getAmount(), payment.getCurrency(),
                    event == null || event.isOpened(), "PAYMENT", null, null, null));
            if (event != null && !event.isSeen()) newCount++;
        }
        return new Inbox(newCount, actions, updates);
    }

    @PostMapping("/seen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void seen(Authentication authentication, @RequestBody List<Long> ids) {
        Long recipient = currentUser(authentication).getId();
        for (int start = 0; start < ids.size(); start += 500) {
            notifications.markSeen(recipient, ids.subList(start, Math.min(start + 500, ids.size())));
        }
    }

    @PostMapping("/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void read(Authentication authentication, @PathVariable Long id) {
        User user = currentUser(authentication);
        AppNotification event = notifications.findByIdAndRecipientId(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        Journey journey = journeys.findById(event.getJourneyId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN));
        boolean canRead = journey.getUser().getId().equals(user.getId())
                || shares.findByJourneyAndUser(journey, user)
                        .map(share -> share.getPermission() == JourneyPermission.READ
                                || share.getPermission() == JourneyPermission.EDIT)
                        .orElse(false);
        if (!canRead) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        notifications.markRead(user.getId(), id);
    }

    private User currentUser(Authentication authentication) {
        return users.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    private static String name(User user) {
        String first = user.getFirstName() == null ? "" : user.getFirstName();
        String last = user.getLastName() == null ? "" : user.getLastName();
        String name = (first + " " + last).trim();
        return name.isEmpty() ? user.getEmail() : name;
    }
}
