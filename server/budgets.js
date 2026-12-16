const express = require("express");
const db = require("./db");
const { wrap } = require("./middleware");

const router = express.Router();
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

// PUT /api/budgets/:month -> set or update monthly budget target
router.put("/:month", wrap(async (req, res) => {
  const month = String(req.params.month || "");
  if (!MONTH_RE.test(month)) {
    return res.status(400).json({ error: "Invalid month." });
  }

  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 9999999999) {
    return res.status(400).json({ error: "Budget must be greater than 0." });
  }

  const rounded = Math.round(amount * 100) / 100;
  await db.query(
    "INSERT INTO budgets (user_id, budget_month, amount) VALUES (?, ?, ?) " +
    "ON DUPLICATE KEY UPDATE amount = VALUES(amount)",
    [req.user.id, month, rounded]
  );
  res.json({ month, amount: rounded });
}));

// DELETE /api/budgets/:month -> clear monthly budget target
router.delete("/:month", wrap(async (req, res) => {
  const month = String(req.params.month || "");
  if (!MONTH_RE.test(month)) {
    return res.status(400).json({ error: "Invalid month." });
  }

  await db.query(
    "DELETE FROM budgets WHERE user_id = ? AND budget_month = ?",
    [req.user.id, month]
  );
  res.json({ ok: true });
}));

module.exports = router;
