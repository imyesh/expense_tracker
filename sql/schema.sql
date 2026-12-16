-- Expense Tracker database (MySQL 8 / MariaDB)
-- Run:  mysql -u root -p < sql/schema.sql

CREATE DATABASE IF NOT EXISTS expense_tracker
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE expense_tracker;

CREATE TABLE IF NOT EXISTS users (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  login_id       VARCHAR(30)  NOT NULL UNIQUE,
  password_hash  VARCHAR(255) NOT NULL,          -- bcrypt hash, never plain text
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
  id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_id  INT UNSIGNED NOT NULL DEFAULT 0,     -- 0 = default category, >0 = user's custom category
  name      VARCHAR(30)  NOT NULL,
  UNIQUE KEY uniq_owner_name (owner_id, name)
);

INSERT IGNORE INTO categories (owner_id, name) VALUES
  (0, 'Food'), (0, 'Transport'), (0, 'Rent'), (0, 'Study'),
  (0, 'Entertainment'), (0, 'Health'), (0, 'Shopping'), (0, 'Other');

CREATE TABLE IF NOT EXISTS expenses (
  id           BIGINT UNSIGNED  AUTO_INCREMENT PRIMARY KEY,
  user_id      INT UNSIGNED     NOT NULL,
  category_id  INT UNSIGNED     NOT NULL,
  title        VARCHAR(100)     NOT NULL,
  amount       DECIMAL(12,2)    NOT NULL,
  expense_date DATE             NOT NULL,
  note         VARCHAR(200)     NULL,
  created_at   TIMESTAMP        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_amount      CHECK (amount > 0),
  CONSTRAINT fk_exp_user     FOREIGN KEY (user_id)     REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_exp_category FOREIGN KEY (category_id) REFERENCES categories(id),
  INDEX idx_user_date (user_id, expense_date)
);

CREATE TABLE IF NOT EXISTS budgets (
  user_id      INT UNSIGNED  NOT NULL,
  budget_month CHAR(7)       NOT NULL,
  amount       DECIMAL(12,2) NOT NULL,
  updated_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, budget_month),
  CONSTRAINT chk_budget_amount CHECK (amount > 0),
  CONSTRAINT fk_budget_user    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
