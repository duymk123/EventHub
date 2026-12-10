package com.eventhub.ticket.service.impl;

import com.eventhub.ticket.client.FaceClient;
import com.eventhub.ticket.client.FaceIdentifyResponse;
import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.common.ScanMethod;
import com.eventhub.ticket.common.ScanType;
import com.eventhub.ticket.common.TicketStatus;
import com.eventhub.ticket.dto.response.FaceTicketOption;
import com.eventhub.ticket.dto.response.GateScanResponse;
import com.eventhub.ticket.entity.Ticket;
import com.eventhub.ticket.exception.BusinessException;
import com.eventhub.ticket.exception.FaceSelectionRequiredException;
import com.eventhub.ticket.repository.TicketRepository;
import com.eventhub.ticket.service.FaceGateService;
import com.eventhub.ticket.service.FaceMatchTokens;
import com.eventhub.ticket.service.GateScanSupport;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class FaceGateServiceImpl implements FaceGateService {
    private static final Logger log = LoggerFactory.getLogger(FaceGateServiceImpl.class);

    private final TicketRepository tickets;
    private final GateScanSupport support;
    private final FaceClient faceClient;
    private final FaceMatchTokens tokens;
    private final Clock clock;
    private final int perMinute;
    /** Thời điểm các lần quét mặt gần nhất của từng người quét (chỉ một instance Ticket ở giai đoạn này). */
    private final Map<UUID, Deque<Instant>> recent = new ConcurrentHashMap<>();

    public FaceGateServiceImpl(TicketRepository tickets, GateScanSupport support, FaceClient faceClient,
                               FaceMatchTokens tokens, Clock clock,
                               @Value("${eventhub.face.scans-per-minute:30}") int perMinute) {
        this.tickets = tickets;
        this.support = support;
        this.faceClient = faceClient;
        this.tokens = tokens;
        this.clock = clock;
        this.perMinute = perMinute;
    }

    @Override
    public GateScanResponse scanByFace(Actor scanner, UUID eventId, UUID gateId, byte[] image, ScanType scanType) {
        if (image == null || image.length == 0) {
            throw new BusinessException(ErrorCode.FACE_IMAGE_INVALID, "Image is required");
        }
        throttle(scanner.userId());
        // Quyền và khung giờ trước khi nhận diện: organizer khác không dùng được để dò ai có vé.
        support.authorize(scanner, eventId);
        TicketStatus required = GateScanSupport.requiredStatus(scanType);
        List<UUID> candidates = tickets.findOwnerIdsByEventAndStatus(eventId, required);
        if (candidates.isEmpty()) {
            throw notMatched();
        }
        FaceIdentifyResponse result = faceClient.identify(image, candidates);
        if (!result.matched()) {
            log.info("Face scan not matched: event={} reason={}", eventId, result.reason());
            throw switch (result.reason()) {
                case "NO_FACE", "MULTIPLE_FACES", "LOW_QUALITY", "INVALID_IMAGE" ->
                        new BusinessException(ErrorCode.FACE_IMAGE_INVALID, "Face image cannot be used");
                case "LIVENESS_FAILED" -> new BusinessException(ErrorCode.FACE_LIVENESS_FAILED, "Liveness check failed");
                default -> notMatched();
            };
        }
        BigDecimal score = BigDecimal.valueOf(result.score()).setScale(4, RoundingMode.HALF_UP);
        List<Ticket> owned = tickets.findByOwnerEventAndStatus(result.userId(), eventId, required);
        if (owned.isEmpty()) {
            // Vé vừa được quét/hủy ở cổng khác giữa lúc lấy ứng viên và lúc nhận diện.
            throw notMatched();
        }
        if (owned.size() == 1) {
            return support.transition(owned.get(0), eventId, gateId, scanType, ScanMethod.FACE, score);
        }
        String token = tokens.issue(result.userId(), eventId, gateId, scanType, scanner.userId(), score);
        throw new FaceSelectionRequiredException(token, owned.stream()
                .map(t -> new FaceTicketOption(t.getId(), t.getTicketType().getName(), t.getSeatLabel(),
                        t.getHolderName()))
                .toList());
    }

    @Override
    public GateScanResponse selectTicket(Actor scanner, String matchToken, UUID ticketId, ScanType scanType) {
        FaceMatchTokens.Claims claims = tokens.verify(matchToken);
        if (!claims.scannerUserId().equals(scanner.userId()) || claims.scanType() != scanType) {
            throw tokenInvalid();
        }
        support.authorize(scanner, claims.eventId());
        Ticket ticket = tickets.findWithTypeById(ticketId).orElseThrow(FaceGateServiceImpl::tokenInvalid);
        if (!ticket.getOwnerUserId().equals(claims.userId())
                || !ticket.getTicketType().getEventId().equals(claims.eventId())) {
            throw tokenInvalid();
        }
        return support.transition(ticket, claims.eventId(), claims.gateId(), scanType, ScanMethod.FACE,
                claims.score());
    }

    /** Giới hạn số lần quét mặt mỗi phút của một người quét, chống dò bằng cách gửi ảnh liên tục. */
    private void throttle(UUID scannerId) {
        Instant now = clock.instant();
        Deque<Instant> times = recent.computeIfAbsent(scannerId, id -> new ArrayDeque<>());
        synchronized (times) {
            while (!times.isEmpty() && times.peekFirst().isBefore(now.minusSeconds(60))) {
                times.pollFirst();
            }
            if (times.size() >= perMinute) {
                throw new BusinessException(ErrorCode.TOO_MANY_REQUESTS, "Too many face scans, please wait");
            }
            times.addLast(now);
        }
    }

    private static BusinessException notMatched() {
        return new BusinessException(ErrorCode.FACE_NOT_MATCHED, "No valid ticket holder matched this face");
    }

    private static BusinessException tokenInvalid() {
        return new BusinessException(ErrorCode.FACE_MATCH_TOKEN_INVALID, "Face match token is invalid or expired");
    }
}
