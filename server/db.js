require("dotenv").config();
const mysql = require("mysql2/promise");

const DEFAULT_CATEGORIES = [
  "Food",
  "Transport",
  "Rent",
  "Study",
  "Entertainment",
  "Health",
  "Shopping",
  "Other"
];

const TABLE_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    login_id      VARCHAR(30)  NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS categories (
    id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    owner_id  INT UNSIGNED NOT NULL DEFAULT 0,
    name      VARCHAR(30)  NOT NULL,
    UNIQUE KEY uniq_owner_name (owner_id, name)
  )`,
  `CREATE TABLE IF NOT EXISTS expenses (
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
  )`,
  `CREATE TABLE IF NOT EXISTS budgets (
    user_id      INT UNSIGNED  NOT NULL,
    budget_month CHAR(7)       NOT NULL,
    amount       DECIMAL(12,2) NOT NULL,
    updated_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, budget_month),
    CONSTRAINT chk_budget_amount CHECK (amount > 0),
    CONSTRAINT fk_budget_user    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`
];

function buildDbConfig() {
  const urlStr = process.env.DATABASE_URL || process.env.MYSQL_URL;
  let base;

  if (urlStr) {
    const parsed = new URL(urlStr);
    base = {
      host: parsed.hostname,
      port: Number(parsed.port) || 3306,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, "")
    };
  } else {
    base = {
      host: process.env.DB_HOST || "localhost",
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || "root",
      password: process.env.DB_PASSWORD || "",
      database: process.env.DB_NAME || "expense_tracker"
    };
  }

  const sslMode = String(process.env.DB_SSL || "").toLowerCase();
  const urlWantsSsl = Boolean(urlStr && /ssl(-?mode)?=(true|require|verify)/i.test(urlStr));
  let ssl;

  if (sslMode === "true" || sslMode === "require" || (sslMode !== "false" && urlWantsSsl)) {
    ssl = {
      minVersion: "TLSv1.2",
      rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false"
    };
    if (process.env.DB_SSL_CA) {
      ssl.ca = process.env.DB_SSL_CA.replace(/\\n/g, "\n");
    }
  }

  return {
    ...base,
    ...(ssl ? { ssl } : {}),
    dateStrings: true, // DATE columns come back as "YYYY-MM-DD"
    waitForConnections: true,
    enableKeepAlive: true,
    connectionLimit: Number(process.env.DB_POOL_LIMIT) || (process.env.VERCEL ? 3 : 10)
  };
}

const pool = mysql.createPool(buildDbConfig());
let schemaReadyPromise = null;

async function migrateLegacyCategories() {
  const [cols] = await pool.query(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS " +
    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND COLUMN_NAME = 'owner_id'"
  );
  if (cols.length > 0) return;

  const [fks] = await pool.query(
    "SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE " +
    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'expenses' AND COLUMN_NAME = 'category_id' " +
    "AND REFERENCED_TABLE_NAME = 'categories'"
  );
  for (const fk of fks) {
    await pool.query("ALTER TABLE expenses DROP FOREIGN KEY ??", [fk.CONSTRAINT_NAME]);
  }

  const [indexes] = await pool.query(
    "SELECT DISTINCT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS " +
    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND COLUMN_NAME = 'name' AND NON_UNIQUE = 0"
  );
  for (const idx of indexes) {
    if (idx.INDEX_NAME !== "PRIMARY") {
      await pool.query("ALTER TABLE categories DROP INDEX ??", [idx.INDEX_NAME]);
    }
  }

  await pool.query(
    "ALTER TABLE categories " +
    "MODIFY COLUMN id INT UNSIGNED NOT NULL AUTO_INCREMENT, " +
    "ADD COLUMN owner_id INT UNSIGNED NOT NULL DEFAULT 0 AFTER id, " +
    "ADD UNIQUE KEY uniq_owner_name (owner_id, name)"
  );
  await pool.query(
    "ALTER TABLE expenses " +
    "MODIFY COLUMN category_id INT UNSIGNED NOT NULL, " +
    "ADD CONSTRAINT fk_exp_category FOREIGN KEY (category_id) REFERENCES categories(id)"
  );
}

async function runSchemaInit() {
  for (const sql of TABLE_STATEMENTS) {
    await pool.query(sql);
  }
  await migrateLegacyCategories();
  await pool.query(
    "INSERT IGNORE INTO categories (owner_id, name) VALUES ?",
    [DEFAULT_CATEGORIES.map((name) => [0, name])]
  );
}

/**
 * Ensures required tables, migrations, and default categories exist.
 * Caches success per process so warm requests do not repeat checks.
 */
async function ensureSchema({ force = false } = {}) {
  if (!force && schemaReadyPromise) return schemaReadyPromise;

  const task = (async () => {
    if (!force) {
      try {
        const [[row]] = await pool.query("SELECT COUNT(*) AS cnt FROM categories WHERE owner_id = 0");
        await pool.query("SELECT 1 FROM expenses LIMIT 1");
        await pool.query("SELECT 1 FROM budgets LIMIT 1");
        if (Number(row.cnt) > 0) return;
      } catch (err) {
        if (err.code !== "ER_NO_SUCH_TABLE" && err.code !== "ER_BAD_FIELD_ERROR") throw err;
      }
    }
    await runSchemaInit();
  })();

  if (!force) {
    schemaReadyPromise = task.catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }

  return task;
}

pool.ensureSchema = ensureSchema;
module.exports = pool;
