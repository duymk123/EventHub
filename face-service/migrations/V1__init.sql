-- face-service: hồ sơ khuôn mặt (chỉ embedding đã mã hóa, không lưu ảnh) và nhật ký đồng ý.
-- user_id là sub Keycloak (UUID CHAR(36)); không có FK sang DB khác.
CREATE TABLE face_profiles (
  user_id          CHAR(36)        PRIMARY KEY,
  -- AES-256-GCM: nonce 12 byte + 512 float32 (2048 byte) + tag 16 byte
  embedding_enc    VARBINARY(2100) NOT NULL,
  model_version    VARCHAR(50)     NOT NULL,
  quality_score    DECIMAL(5,4)    NOT NULL,
  consent_version  VARCHAR(20)     NOT NULL,
  consented_at     TIMESTAMP       NOT NULL,
  enrolled_at      TIMESTAMP       NOT NULL,
  updated_at       TIMESTAMP       NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE face_consent_log (
  id               CHAR(36)    PRIMARY KEY,
  user_id          CHAR(36)    NOT NULL,
  action           VARCHAR(20) NOT NULL,
  consent_version  VARCHAR(20) NULL,
  occurred_at      TIMESTAMP   NOT NULL,
  CONSTRAINT chk_consent_action CHECK (action IN ('ENROLL','RE_ENROLL','DELETE')),
  INDEX idx_consent_user (user_id, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
