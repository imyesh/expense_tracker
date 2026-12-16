require("dotenv").config();
const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");
const db = require("./db");
const { wrap, requireAuth } = require("./middleware");

const app = express();
const publicDir = path.join(__dirname, "..", "public");
const DB_CONN_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "ER_ACCESS_DENIED_ERROR",
  "HANDSHAKE_NO_SSL_SUPPORT",
  "PROTOCOL_CONNECTION_LOST"
]);

app.set("trust proxy", 1);
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "DENY");
  res.set("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// Ensure database tables and default categories exist before handling API requests
app.use("/api", wrap(async (req, res, next) => {
  if (process.env.AUTO_INIT_DB !== "false") {
    await db.ensureSchema();
  }
  next();
}));

app.get("/api/health", wrap(async (req, res) => {
  await db.query("SELECT 1");
  res.json({ ok: true, db: "connected" });
}));

// API routes
app.use("/api/auth", require("./auth"));
app.use("/api/expenses", requireAuth, require("./expenses"));
app.use("/api/categories", requireAuth, require("./categories"));
app.use("/api/budgets", requireAuth, require("./budgets"));
app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

// Static frontend (used in local mode; Vercel serves /public directly from CDN)
app.use(express.static(publicDir));
app.get("*", (req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

// Error handler
app.use((err, req, res, next) => {
  if (DB_CONN_ERROR_CODES.has(err.code)) {
    console.error(err);
    return res.status(503).json({
      error: "Database unavailable. Check your database connection settings."
    });
  }
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? "Server error." : "Bad request." });
});

module.exports = app;
