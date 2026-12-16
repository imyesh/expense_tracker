const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");
const db = require("./db");
const { wrap, requireAuth } = require("./middleware");

const router = express.Router();
const LOGIN_RE = /^[a-z0-9_.-]{3,30}$/;
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10); // keeps login timing similar for unknown IDs
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 25,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait a few minutes and try again." }
});

function cookieOptions(req) {
  const proto = req.headers["x-forwarded-proto"];
  const isLocal = req.hostname === "localhost" || req.hostname === "127.0.0.1";
  const isSecure = req.secure || proto === "https" || (process.env.NODE_ENV === "production" && !isLocal);
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: Boolean(isSecure),
    path: "/"
  };
}

function startSession(req, res, user) {
  if (!process.env.JWT_SECRET) {
    const err = new Error("JWT_SECRET is not set.");
    err.status = 500;
    throw err;
  }
  const token = jwt.sign(
    { id: user.id, loginId: user.login_id },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
  res.cookie("token", token, {
    ...cookieOptions(req),
    maxAge: SESSION_MAX_AGE_MS
  });
}

// POST /api/auth/signup
router.post("/signup", authLimiter, wrap(async (req, res) => {
  const loginId = String(req.body.loginId || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (!LOGIN_RE.test(loginId)) {
    return res.status(400).json({ error: "Login ID: 3-30 letters, numbers, dot, dash or underscore." });
  }
  if (password.length < 6 || password.length > 72) {
    return res.status(400).json({ error: "Password must be 6 to 72 characters." });
  }

  const hash = await bcrypt.hash(password, 10);
  try {
    const [result] = await db.query(
      "INSERT INTO users (login_id, password_hash) VALUES (?, ?)",
      [loginId, hash]
    );
    startSession(req, res, { id: result.insertId, login_id: loginId });
    res.status(201).json({ user: { id: result.insertId, loginId } });
  } catch (e) {
    if (e.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "That login ID is already taken." });
    }
    throw e;
  }
}));

// POST /api/auth/login
router.post("/login", authLimiter, wrap(async (req, res) => {
  const loginId = String(req.body.loginId || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  const [rows] = await db.query(
    "SELECT id, login_id, password_hash FROM users WHERE login_id = ?",
    [loginId]
  );
  const user = rows[0];
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

  if (!user || !ok) {
    return res.status(401).json({ error: "Wrong login ID or password." });
  }
  startSession(req, res, user);
  res.json({ user: { id: user.id, loginId: user.login_id } });
}));

// POST /api/auth/logout
router.post("/logout", (req, res) => {
  res.clearCookie("token", cookieOptions(req));
  res.json({ ok: true });
});

// GET /api/auth/me  (who is logged in?)
router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// PUT /api/auth/password
router.put("/password", requireAuth, wrap(async (req, res) => {
  const currentPassword = String(req.body.currentPassword || "");
  const newPassword = String(req.body.newPassword || "");

  if (!currentPassword) {
    return res.status(400).json({ error: "Current password is required." });
  }
  if (newPassword.length < 6 || newPassword.length > 72) {
    return res.status(400).json({ error: "New password must be 6 to 72 characters." });
  }

  const [rows] = await db.query(
    "SELECT password_hash FROM users WHERE id = ?",
    [req.user.id]
  );
  if (!rows.length) {
    return res.status(401).json({ error: "Please log in." });
  }

  const ok = await bcrypt.compare(currentPassword, rows[0].password_hash);
  if (!ok) {
    return res.status(401).json({ error: "Current password is incorrect." });
  }

  const nextHash = await bcrypt.hash(newPassword, 10);
  await db.query("UPDATE users SET password_hash = ? WHERE id = ?", [nextHash, req.user.id]);
  res.json({ ok: true });
}));

// DELETE /api/auth/account
router.delete("/account", requireAuth, wrap(async (req, res) => {
  const password = String(req.body.password || "");
  if (!password) {
    return res.status(400).json({ error: "Enter your password to confirm account deletion." });
  }

  const [rows] = await db.query(
    "SELECT password_hash FROM users WHERE id = ?",
    [req.user.id]
  );
  if (!rows.length) {
    return res.status(401).json({ error: "Please log in." });
  }

  const ok = await bcrypt.compare(password, rows[0].password_hash);
  if (!ok) {
    return res.status(401).json({ error: "Incorrect password." });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("DELETE FROM expenses WHERE user_id = ?", [req.user.id]);
    await conn.query("DELETE FROM budgets WHERE user_id = ?", [req.user.id]);
    await conn.query("DELETE FROM categories WHERE owner_id = ?", [req.user.id]);
    await conn.query("DELETE FROM users WHERE id = ?", [req.user.id]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  res.clearCookie("token", cookieOptions(req));
  res.json({ ok: true });
}));

module.exports = router;
