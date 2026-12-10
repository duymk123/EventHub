package com.eventhub.ticket.service.impl;

import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.common.ScanMethod;
import com.eventhub.ticket.common.ScanType;
import com.eventhub.ticket.dto.request.GateScanRequest;
import com.eventhub.ticket.dto.response.GateScanResponse;
import com.eventhub.ticket.entity.Ticket;
import com.eventhub.ticket.exception.BusinessException;
import com.eventhub.ticket.repository.TicketRepository;
import com.eventhub.ticket.service.GateScanSupport;
import com.eventhub.ticket.service.GateService;
import org.springframework.stereotype.Service;

/** Quét QR. Kiểm quyền, khung giờ và CAS dùng chung với quét mặt qua {@link GateScanSupport}. */
@Service
public class GateServiceImpl implements GateService {
    private final TicketRepository tickets;
    private final GateScanSupport support;

    public GateServiceImpl(TicketRepository tickets, GateScanSupport support) {
        this.tickets = tickets;
        this.support = support;
    }

    @Override
    public GateScanResponse scan(Actor scanner, GateScanRequest request, ScanType scanType) {
        // Kiểm tra quyền trên sự kiện trước khi tra QR: organizer khác không dò được QR nào hợp lệ/thuộc sự kiện nào.
        support.authorize(scanner, request.eventId());
        Ticket ticket = tickets.findByQrCodeValue(request.qrCodeValue().trim())
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_QR, "QR code is not valid"));
        if (!ticket.getTicketType().getEventId().equals(request.eventId())) {
            throw new BusinessException(ErrorCode.TICKET_WRONG_EVENT, "Ticket belongs to another event");
        }
        return support.transition(ticket, request.eventId(), request.gateId(), scanType, ScanMethod.QR, null);
    }
}
