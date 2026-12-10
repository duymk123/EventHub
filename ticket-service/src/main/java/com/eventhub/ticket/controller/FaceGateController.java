package com.eventhub.ticket.controller;

import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.common.ScanType;
import com.eventhub.ticket.dto.request.FaceSelectRequest;
import com.eventhub.ticket.dto.response.GateScanResponse;
import com.eventhub.ticket.exception.BusinessException;
import com.eventhub.ticket.service.FaceGateService;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.UUID;

/**
 * Soát vé bằng khuôn mặt, bên cạnh QR ở {@link GateController}. Tắt bằng eventhub.face.enabled=false thì các
 * đường này trả 404, QR không bị ảnh hưởng.
 */
@RestController
@RequestMapping("/api/v1/gate")
@ConditionalOnProperty(name = "eventhub.face.enabled", havingValue = "true")
public class FaceGateController {
    private final FaceGateService faceGateService;

    public FaceGateController(FaceGateService faceGateService) {
        this.faceGateService = faceGateService;
    }

    @PostMapping(path = "/check-in/face", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public GateScanResponse checkIn(@AuthenticationPrincipal Actor actor, @RequestPart("image") MultipartFile image,
                                    @RequestParam UUID eventId, @RequestParam UUID gateId) {
        return faceGateService.scanByFace(actor, eventId, gateId, bytes(image), ScanType.CHECK_IN);
    }

    @PostMapping("/check-in/face/select")
    public GateScanResponse selectCheckIn(@AuthenticationPrincipal Actor actor,
                                          @Valid @RequestBody FaceSelectRequest request) {
        return faceGateService.selectTicket(actor, request.matchToken(), request.ticketId(), ScanType.CHECK_IN);
    }

    @PostMapping(path = "/check-out/face", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public GateScanResponse checkOut(@AuthenticationPrincipal Actor actor, @RequestPart("image") MultipartFile image,
                                     @RequestParam UUID eventId, @RequestParam UUID gateId) {
        return faceGateService.scanByFace(actor, eventId, gateId, bytes(image), ScanType.CHECK_OUT);
    }

    @PostMapping("/check-out/face/select")
    public GateScanResponse selectCheckOut(@AuthenticationPrincipal Actor actor,
                                           @Valid @RequestBody FaceSelectRequest request) {
        return faceGateService.selectTicket(actor, request.matchToken(), request.ticketId(), ScanType.CHECK_OUT);
    }

    private static byte[] bytes(MultipartFile image) {
        try {
            return image.getBytes();
        } catch (IOException error) {
            throw new BusinessException(ErrorCode.FACE_IMAGE_INVALID, "Cannot read image");
        }
    }
}
