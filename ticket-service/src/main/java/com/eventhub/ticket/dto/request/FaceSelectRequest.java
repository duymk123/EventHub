package com.eventhub.ticket.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/** Chọn vé sau 409 FACE_MULTIPLE_TICKETS. */
public record FaceSelectRequest(@NotBlank @Size(max = 2048) String matchToken, @NotNull UUID ticketId) {
}
