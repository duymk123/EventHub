package com.eventhub.ticket.service;

import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.common.ScanType;
import com.eventhub.ticket.exception.BusinessException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

/**
 * Token ngắn hạn cho bước chọn vé sau khi nhận ra mặt một người có nhiều vé: base64url(JSON) + "." +
 * base64url(HMAC-SHA256). Ticket không lưu trạng thái tạm, bước chọn vé không gửi lại ảnh. Dùng lại trong hạn không
 * gây hại vì CAS chặn quét trùng. Không log token.
 */
@Component
public class FaceMatchTokens {
    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DECODER = Base64.getUrlDecoder();

    public record Claims(UUID userId, UUID eventId, UUID gateId, ScanType scanType, UUID scannerUserId,
                         BigDecimal score, Instant expiresAt) {
    }

    private final byte[] secret;
    private final Duration ttl;
    private final Clock clock;
    private final ObjectMapper mapper;

    public FaceMatchTokens(@Value("${eventhub.face.match-token-secret}") String secret,
                           @Value("${eventhub.face.match-token-ttl:PT60S}") Duration ttl,
                           Clock clock, ObjectMapper mapper) {
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
        if (this.secret.length < 32) {
            throw new IllegalStateException("eventhub.face.match-token-secret must be at least 32 bytes");
        }
        this.ttl = ttl;
        this.clock = clock;
        this.mapper = mapper;
    }

    public Duration ttl() {
        return ttl;
    }

    public String issue(UUID userId, UUID eventId, UUID gateId, ScanType scanType, UUID scannerUserId,
                        BigDecimal score) {
        try {
            Claims claims = new Claims(userId, eventId, gateId, scanType, scannerUserId, score,
                    clock.instant().plus(ttl));
            String payload = ENCODER.encodeToString(mapper.writeValueAsBytes(claims));
            return payload + "." + ENCODER.encodeToString(sign(payload));
        } catch (Exception error) {
            throw new IllegalStateException("Cannot issue face match token", error);
        }
    }

    public Claims verify(String token) {
        int dot = token == null ? -1 : token.indexOf('.');
        if (dot <= 0) {
            throw invalid();
        }
        try {
            String payload = token.substring(0, dot);
            byte[] signature = DECODER.decode(token.substring(dot + 1));
            if (!MessageDigest.isEqual(sign(payload), signature)) {
                throw invalid();
            }
            Claims claims = mapper.readValue(DECODER.decode(payload), Claims.class);
            if (claims.expiresAt() == null || !clock.instant().isBefore(claims.expiresAt())) {
                throw invalid();
            }
            return claims;
        } catch (BusinessException error) {
            throw error;
        } catch (Exception error) {
            throw invalid();
        }
    }

    private byte[] sign(String payload) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret, "HmacSHA256"));
        return mac.doFinal(payload.getBytes(StandardCharsets.US_ASCII));
    }

    private static BusinessException invalid() {
        return new BusinessException(ErrorCode.FACE_MATCH_TOKEN_INVALID, "Face match token is invalid or expired");
    }
}
