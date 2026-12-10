CREATE TABLE IF NOT EXISTS app_notifications (
    id BIGINT NOT NULL AUTO_INCREMENT,
    recipient_id BIGINT NOT NULL,
    journey_id BIGINT NOT NULL,
    source_id BIGINT NULL,
    transaction_id BIGINT NULL,
    transaction_type VARCHAR(255) NULL,
    message VARCHAR(1024) NULL,
    kind VARCHAR(255) NOT NULL,
    seen BOOLEAN NOT NULL DEFAULT FALSE,
    opened BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (id),
    UNIQUE KEY uk_app_notifications_source (kind, source_id),
    KEY ix_app_notifications_recipient (recipient_id, id)
);

ALTER TABLE app_notifications
    MODIFY COLUMN source_id BIGINT NULL,
    ADD COLUMN IF NOT EXISTS transaction_id BIGINT NULL,
    ADD COLUMN IF NOT EXISTS message VARCHAR(1024) NULL,
    ADD COLUMN IF NOT EXISTS transaction_type VARCHAR(255) NULL;
