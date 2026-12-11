package com.eventhub.order.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.UUID;

@Entity
@Table(name = "order_holders",
        uniqueConstraints = @UniqueConstraint(name = "uk_holder_seat", columnNames = {"order_item_id", "seat_id"}))
@Getter
@Setter
@NoArgsConstructor
public class OrderHolder {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(nullable = false, updatable = false, length = 36)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_item_id", nullable = false)
    private OrderItem orderItem;

    /** C12: ghế Ticket đã giữ cho người nhận này (tham chiếu mềm sang ticket-service). */
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "seat_id", nullable = false, length = 36)
    private UUID seatId;

    /** Snapshot nhãn ghế (vd B-07) từ phản hồi reserve của Ticket. */
    @Column(name = "seat_label", nullable = false, length = 24)
    private String seatLabel;

    @Column(name = "holder_name", nullable = false, length = 100)
    private String holderName;

    @Column(name = "holder_email", length = 255)
    private String holderEmail;

    @Column(name = "holder_phone", length = 20)
    private String holderPhone;
}
