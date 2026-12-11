package com.eventhub.ticket.repository;

import com.eventhub.ticket.entity.EventVenueLayout;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface EventVenueLayoutRepository extends JpaRepository<EventVenueLayout, UUID> {
}
