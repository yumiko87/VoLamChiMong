-- VoLamChiMong MySQL 8.4 Initial Schema
-- Designed for dirty-role delta upserts, soft-delete/restore, and anti-dupe economy auditing.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  applied_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS game_state_meta (
  id TINYINT PRIMARY KEY,
  next_role_id BIGINT NOT NULL DEFAULT 100001,
  revision BIGINT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO game_state_meta (id, next_role_id, revision) VALUES (1, 100001, 0);

CREATE TABLE IF NOT EXISTS accounts (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(32) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  locked_at BIGINT NULL,
  created_at BIGINT NOT NULL,
  INDEX idx_accounts_locked (locked_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS characters (
  id BIGINT PRIMARY KEY,
  account_id BIGINT NOT NULL,
  name VARCHAR(32) NOT NULL,
  sect TINYINT NOT NULL,
  scene_id INT NOT NULL,
  level SMALLINT NOT NULL DEFAULT 1,
  state_json JSON NOT NULL,
  revision BIGINT NOT NULL DEFAULT 1,
  deleted_at BIGINT NULL,
  updated_at BIGINT NOT NULL,
  INDEX idx_characters_account (account_id, deleted_at),
  INDEX idx_characters_name (name),
  CONSTRAINT fk_characters_account FOREIGN KEY (account_id) REFERENCES accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS economy_ledger (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  tx_id CHAR(36) NOT NULL,
  idempotency_key VARCHAR(160) NOT NULL UNIQUE,
  actor_role_id BIGINT NOT NULL,
  counterparty_role_id BIGINT NULL,
  currency ENUM('copper', 'gold', 'boundGold') NOT NULL,
  delta BIGINT NOT NULL,
  balance_before BIGINT NOT NULL,
  balance_after BIGINT NOT NULL,
  reason VARCHAR(128) NOT NULL,
  channel_id SMALLINT NOT NULL,
  created_at BIGINT NOT NULL,
  INDEX idx_ledger_actor_time (actor_role_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ts BIGINT NOT NULL,
  level ENUM('info', 'warn', 'security') NOT NULL,
  action VARCHAR(64) NOT NULL,
  actor VARCHAR(64) NOT NULL,
  ip VARCHAR(64) NULL,
  details_json JSON NOT NULL,
  INDEX idx_audit_action_ts (action, ts)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO schema_migrations (version, applied_at) VALUES ('001_initial_schema', UNIX_TIMESTAMP() * 1000);
