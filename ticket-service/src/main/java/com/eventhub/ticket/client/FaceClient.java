package com.eventhub.ticket.client;

import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.exception.BusinessException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Gọi POST /internal/faces/identify của face-service bằng token client_credentials của Ticket. Mọi lỗi mạng,
 * timeout, 5xx hay phản hồi sai hợp đồng → FACE_SERVICE_UNAVAILABLE; không bao giờ đổi thành FACE_NOT_MATCHED.
 * Không log ảnh.
 */
@Component
public class FaceClient {
    private static final Logger log = LoggerFactory.getLogger(FaceClient.class);

    private final RestClient restClient;
    private final ServiceTokenProvider tokens;

    public FaceClient(@Value("${eventhub.face.base-url}") String baseUrl, ServiceTokenProvider tokens) {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(2));
        factory.setReadTimeout(Duration.ofSeconds(4));
        this.restClient = RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build();
        this.tokens = tokens;
    }

    public FaceIdentifyResponse identify(byte[] image, List<UUID> candidates) {
        try {
            return call(image, candidates);
        } catch (HttpClientErrorException.Unauthorized error) {
            tokens.invalidate();
            try {
                return call(image, candidates);
            } catch (RuntimeException retryError) {
                throw unavailable(retryError);
            }
        } catch (BusinessException error) {
            throw error;
        } catch (RestClientException | IllegalStateException error) {
            throw unavailable(error);
        }
    }

    private FaceIdentifyResponse call(byte[] image, List<UUID> candidates) {
        HttpHeaders imageHeaders = new HttpHeaders();
        imageHeaders.setContentType(MediaType.IMAGE_JPEG);
        HttpHeaders jsonHeaders = new HttpHeaders();
        jsonHeaders.setContentType(MediaType.APPLICATION_JSON);

        var body = new LinkedMultiValueMap<String, Object>();
        body.add("image", new HttpEntity<>(new ByteArrayResource(image) {
            @Override
            public String getFilename() {
                return "gate.jpg";
            }
        }, imageHeaders));
        body.add("request", new HttpEntity<>(Map.of("candidateUserIds", candidates), jsonHeaders));

        FaceIdentifyResponse result = restClient.post().uri("/internal/faces/identify")
                .headers(headers -> headers.setBearerAuth(tokens.getToken()))
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body)
                .retrieve()
                .body(FaceIdentifyResponse.class);
        if (result == null || (result.matched() && (result.userId() == null || result.score() == null))
                || (!result.matched() && result.reason() == null)) {
            throw new IllegalStateException("Invalid face-service response");
        }
        return result;
    }

    private static BusinessException unavailable(Exception cause) {
        log.warn("face-service unavailable: {}", cause.getClass().getSimpleName());
        return new BusinessException(ErrorCode.FACE_SERVICE_UNAVAILABLE, "Face service unavailable");
    }
}
