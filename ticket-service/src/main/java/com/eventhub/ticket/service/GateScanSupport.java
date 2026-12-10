package com.eventhub.ticket.service;

import com.eventhub.ticket.client.EventClient;
import com.eventhub.ticket.client.InternalEventResponse;
import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.common.BusinessRole;
import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.common.ScanMethod;
import com.eventhub.ticket.common.ScanType;
import com.eventhub.ticket.common.TicketStatus;
import com.eventhub.ticket.dto.response.GateScanResponse;
import com.eventhub.ticket.entity.Ticket;
import com.eventhub.ticket.entity.TicketScan;
import com.eventhub.ticket.exception.BusinessException;
import com.eventhub.ticket.repository.TicketRepository;
import com.eventhub.ticket.repository.TicketScanRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Hai bước dùng chung cho quét QR và quét mặt, để cả hai đi qua đúng một đoạn kiểm quyền và một đoạn CAS + log +
 * outbox: một cổng quét QR và một cổng quét mặt cùng một vé thì vẫn chỉ một bên thắng.
 */
@Component
public class GateScanSupport {
    private final TicketRepository tickets;
    private final TicketScanRepository scans;
    private final EventClient eventClient;
    private final OutboxWriter outbox;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final Duration openBefore;

    public GateScanSupport(TicketRepository tickets, TicketScanRepository scans, EventClient eventClient,
                           OutboxWriter outbox, TransactionTemplate tx, Clock clock,
                           @Value("${eventhub.ticket.gate.open-before:PT1H}") Duration openBefore) {
        this.tickets = tickets;
        this.scans = scans;
        this.eventClient = eventClient;
        this.outbox = outbox;
        this.tx = tx;
        this.clock = clock;
        this.openBefore = openBefore;
    }

    /**
     * Kiểm quyền trên sự kiện trước khi tra QR hay nhận diện mặt: organizer khác không dò được vé/người của sự kiện
     * không phải của mình. Sau đó kiểm khung giờ quét (C07).
     */
    public InternalEventResponse authorize(Actor scanner, UUID eventId) {
        InternalEventResponse event = eventClient.getInternal(eventId);
        if (scanner.role() == BusinessRole.ORGANIZER && !event.organizerId().equals(scanner.userId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN_NOT_OWNER, "Event belongs to another organizer");
        }
        ensureScanWindow(event);
        return event;
    }

    /** Trạng thái vé phải có trước khi quét: ISSUED để vào, CHECKED_IN để ra. */
    public static TicketStatus requiredStatus(ScanType scanType) {
        return scanType == ScanType.CHECK_IN ? TicketStatus.ISSUED : TicketStatus.CHECKED_IN;
    }

    /** CAS trạng thái + ticket_scans + outbox trong một transaction. ticket phải đã nạp ticketType. */
    public GateScanResponse transition(Ticket ticket, UUID eventId, UUID gateId, ScanType scanType,
                                       ScanMethod method, BigDecimal matchScore) {
        TicketStatus from = requiredStatus(scanType);
        TicketStatus to = scanType == ScanType.CHECK_IN ? TicketStatus.CHECKED_IN : TicketStatus.CHECKED_OUT;
        return tx.execute(status -> {
            // CAS: hai cổng quét cùng vé thì chỉ một bên đổi được trạng thái, bên kia nhận INVALID_TICKET_STATE.
            if (tickets.compareAndSetStatus(ticket.getId(), from, to) != 1) {
                throw new BusinessException(ErrorCode.INVALID_TICKET_STATE,
                        "Ticket is not eligible for " + scanType);
            }
            Instant now = clock.instant();
            TicketScan scan = new TicketScan();
            scan.setTicket(tickets.getReferenceById(ticket.getId()));
            scan.setGateId(gateId);
            scan.setScanType(scanType);
            scan.setScannedAt(now);
            scan.setScanMethod(method);
            scan.setMatchScore(matchScore);
            scans.save(scan);

            Map<String, Object> fields = new LinkedHashMap<>();
            fields.put("ticketId", ticket.getId());
            fields.put("ticketTypeId", ticket.getTicketType().getId());
            fields.put("gateId", gateId);
            fields.put("scannedAt", now);
            String topic = scanType == ScanType.CHECK_IN ? "ticket.checked-in" : "ticket.checked-out";
            outbox.append(topic, ticket.getId(), eventId, now, fields);
            return new GateScanResponse(ticket.getId(), to, scanType, now, method, ticket.getSeatLabel(),
                    ticket.getHolderName());
        });
    }

    /** C07: mở cổng từ open-before (mặc định 60 phút) trước startTime đến hết endTime, cho cả check-in và check-out. */
    private void ensureScanWindow(InternalEventResponse event) {
        Instant now = clock.instant();
        if (event.startTime() == null || event.endTime() == null
                || now.isBefore(event.startTime().minus(openBefore)) || now.isAfter(event.endTime())) {
            throw new BusinessException(ErrorCode.SCAN_OUTSIDE_EVENT_TIME,
                    "Scanning is only allowed from " + openBefore.toMinutes() + " minutes before the event starts "
                            + "until it ends");
        }
    }
}
