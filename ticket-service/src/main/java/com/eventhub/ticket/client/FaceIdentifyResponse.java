package com.eventhub.ticket.client;

import java.util.UUID;

/**
 * Kết quả POST /internal/faces/identify của face-service. matched=false đi kèm reason: NO_FACE, MULTIPLE_FACES,
 * LOW_QUALITY, INVALID_IMAGE, LIVENESS_FAILED, NO_ENROLLED_CANDIDATE, BELOW_THRESHOLD, AMBIGUOUS.
 */
public record FaceIdentifyResponse(boolean matched, UUID userId, Double score, Double secondScore, Double liveness,
                                   String reason, String modelVersion) {
}
