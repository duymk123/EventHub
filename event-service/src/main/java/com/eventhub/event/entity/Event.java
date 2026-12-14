package com.eventhub.event.entity;

import com.eventhub.event.common.EventStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UuidGenerator;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

/**
 * Sự kiện theo DDL Event. organizerId là Keycloak sub của ORGANIZER (khóa mềm, không FK sang Auth).
 */
@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
@Builder
@Entity
// Tên index/FK/CHECK trùng V1 nên Hibernate chỉ thấy chúng là đã đúng; ddl-auto không tạo lại thứ đã có.
@Table(name = "events", indexes = {
        @Index(name = "idx_events_public", columnList = "status, start_time"),
        @Index(name = "idx_events_owner", columnList = "organizer_id, created_at"),
        @Index(name = "fk_events_category", columnList = "category_id")
})
public class Event extends BaseEntity {

    @Id
    @UuidGenerator
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "id", length = 36, nullable = false, updatable = false)
    private UUID id;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "organizer_id", length = 36, nullable = false, updatable = false)
    private UUID organizerId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "category_id", nullable = false)
    private Category category;

    @Column(name = "title", nullable = false, length = 255)
    private String title;

    /** TEXT trong V1: khai báo tường minh thay vì để Hibernate tự đoán kiểu cột. */
    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "venue", nullable = false, length = 255)
    private String venue;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    @Builder.Default
    private EventStatus status = EventStatus.DRAFT;

    @Column(name = "start_time", nullable = false)
    private Instant startTime;

    @Column(name = "end_time", nullable = false)
    private Instant endTime;

    /** Lý do từ chối (API trả là rejectReason); xóa khi organizer sửa lại để nộp vòng mới. */
    @Column(name = "review_reason", columnDefinition = "TEXT")
    private String reviewReason;

    @Column(name = "featured", nullable = false)
    @Builder.Default
    private boolean featured = false;
}
