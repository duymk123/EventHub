package com.eventhub.event.service;

import com.eventhub.event.common.EventStatus;
import com.eventhub.event.repository.EventRepository;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;

/** Automatically closes published events after their scheduled end time. */
@Component
public class EventExpirationScheduler {
    private final EventRepository events;
    private final Clock clock;

    public EventExpirationScheduler(EventRepository events, Clock clock) {
        this.events = events;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${eventhub.event.expiration-delay-ms:60000}")
    @Transactional
    public void closeExpiredEvents() {
        events.closeExpiredPublished(EventStatus.PUBLISHED, EventStatus.CLOSED, clock.instant());
    }
}
