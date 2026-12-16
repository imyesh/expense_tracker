CREATE DATABASE IF NOT EXISTS expense_tracker CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE expense_tracker;

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  login_id      VARCHAR(30)  NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (CHAR_LENGTH(login_id) BETWEEN 3 AND 30)
);

CREATE TABLE IF NOT EXISTS categories (
  id   TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(30) NOT NULL UNIQUE
);

INSERT IGNORE INTO categories (name) VALUES
  ('Food'), ('Transport'), ('Rent'), ('Study'),
  ('Entertainment'), ('Health'), ('Shopping'), ('Other');

CREATE TABLE IF NOT EXISTS expenses (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id      INT UNSIGNED     NOT NULL,
  category_id  TINYINT UNSIGNED NOT NULL,
  title        VARCHAR(100)     NOT NULL,
  amount       DECIMAL(12,2)    NOT NULL,
  expense_date DATE             NOT NULL,
  note         VARCHAR(200),
  created_at   TIMESTAMP        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (amount > 0),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id),
  INDEX idx_user_date (user_id, expense_date)
);
