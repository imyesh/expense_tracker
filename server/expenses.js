const express = require("express");
const db = require("./db");
const { wrap } = require("./middleware");

const router = express.Router();
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

// First day of the month (shifted back by `back` months) and first day of the next month
function monthRange(month, back) {
  const [y, m] = month.split("-").map(Number);
  const fmt = (d) => d.toISOString().slice(0, 10);
  return {
    start: fmt(new Date(Date.UTC(y, m - 1 - (back || 0), 1))),
    end: fmt(new Date(Date.UTC(y, m, 1)))
  };
}

function isValidDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function readExpense(body) {
  const title = String(body.title || "").trim();
  const amount = Number(body.amount);
  const date = String(body.date || "");
  const category = String(body.category || "");
  const note = String(body.note || "").trim();
  let error = null;

  if (!title || title.length > 100) error = "Title is required (max 100 characters).";
  else if (!Number.isFinite(amount) || amount <= 0 || amount > 9999999999) error = "Amount must be greater than 0.";
  else if (!isValidDate(date)) error = "Pick a valid date.";
  else if (note.length > 200) error = "Note is too long (max 200 characters).";

  return { title, amount: Math.round(amount * 100) / 100, date, category, note: note || null, error };
}

async function categoryId(name, userId) {
  const [rows] = await db.query(
    "SELECT id FROM categories WHERE name = ? AND owner_id IN (0, ?) ORDER BY owner_id DESC LIMIT 1",
    [name, userId]
  );
  return rows.length ? rows[0].id : null;
}

// GET /api/expenses?month=2026-10&q=lunch&category=Food
router.get("/", wrap(async (req, res) => {
  const month = String(req.query.month || "");
  if (!MONTH_RE.test(month)) return res.status(400).json({ error: "Invalid month." });

  const { start, end } = monthRange(month);
  const q = String(req.query.q || "").replace(/[\\%_]/g, "\\$&");
  const category = String(req.query.category || "");

  let sql =
    "SELECT e.id, e.title, c.name AS category, e.amount, e.expense_date AS date, e.note " +
    "FROM expenses e JOIN categories c ON c.id = e.category_id " +
    "WHERE e.user_id = ? AND e.expense_date >= ? AND e.expense_date < ? AND e.title LIKE ?";
  const params = [req.user.id, start, end, "%" + q + "%"];

  if (category) {
    sql += " AND c.name = ?";
    params.push(category);
  }
  sql += " ORDER BY e.expense_date DESC, e.created_at DESC, e.id DESC";

  const [rows] = await db.query(sql, params);
  res.json(rows.map((r) => ({ ...r, amount: Number(r.amount) })));
}));

// GET /api/expenses/summary?month=2026-10  -> total, count, budget, by category, last 6 months
router.get("/summary", wrap(async (req, res) => {
  const month = String(req.query.month || "");
  if (!MONTH_RE.test(month)) return res.status(400).json({ error: "Invalid month." });

  const { start, end } = monthRange(month);
  const [[totals]] = await db.query(
    "SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM expenses " +
    "WHERE user_id = ? AND expense_date >= ? AND expense_date < ?",
    [req.user.id, start, end]
  );

  const [byCategory] = await db.query(
    "SELECT c.name AS category, SUM(e.amount) AS total " +
    "FROM expenses e JOIN categories c ON c.id = e.category_id " +
    "WHERE e.user_id = ? AND e.expense_date >= ? AND e.expense_date < ? " +
    "GROUP BY c.name ORDER BY total DESC",
    [req.user.id, start, end]
  );

  const trendStart = monthRange(month, 5).start;
  const [trendRows] = await db.query(
    "SELECT DATE_FORMAT(expense_date, '%Y-%m') AS month, SUM(amount) AS total FROM expenses " +
    "WHERE user_id = ? AND expense_date >= ? AND expense_date < ? GROUP BY month",
    [req.user.id, trendStart, end]
  );
  const byMonth = {};
  trendRows.forEach((r) => { byMonth[r.month] = Number(r.total); });

  const trend = [];
  for (let i = 5; i >= 0; i--) {
    const key = monthRange(month, i).start.slice(0, 7);
    trend.push({ month: key, total: byMonth[key] || 0 });
  }

  const [budgetRows] = await db.query(
    "SELECT amount FROM budgets WHERE user_id = ? AND budget_month = ?",
    [req.user.id, month]
  );

  res.json({
    total: Number(totals.total),
    count: Number(totals.count),
    budget: budgetRows.length ? Number(budgetRows[0].amount) : null,
    byCategory: byCategory.map((r) => ({ category: r.category, total: Number(r.total) })),
    trend
  });
}));

// POST /api/expenses
router.post("/", wrap(async (req, res) => {
  const e = readExpense(req.body);
  if (e.error) return res.status(400).json({ error: e.error });
  const catId = await categoryId(e.category, req.user.id);
  if (!catId) return res.status(400).json({ error: "Unknown category." });

  const [result] = await db.query(
    "INSERT INTO expenses (user_id, category_id, title, amount, expense_date, note) VALUES (?, ?, ?, ?, ?, ?)",
    [req.user.id, catId, e.title, e.amount, e.date, e.note]
  );
  res.status(201).json({ id: result.insertId });
}));

// PUT /api/expenses/:id  (user_id in WHERE: you can only change your own rows)
router.put("/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid id." });
  const e = readExpense(req.body);
  if (e.error) return res.status(400).json({ error: e.error });
  const catId = await categoryId(e.category, req.user.id);
  if (!catId) return res.status(400).json({ error: "Unknown category." });

  const [result] = await db.query(
    "UPDATE expenses SET category_id = ?, title = ?, amount = ?, expense_date = ?, note = ? " +
    "WHERE id = ? AND user_id = ?",
    [catId, e.title, e.amount, e.date, e.note, id, req.user.id]
  );
  if (!result.affectedRows) return res.status(404).json({ error: "Expense not found." });
  res.json({ ok: true });
}));

// DELETE /api/expenses/:id
router.delete("/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid id." });

  const [result] = await db.query(
    "DELETE FROM expenses WHERE id = ? AND user_id = ?",
    [id, req.user.id]
  );
  if (!result.affectedRows) return res.status(404).json({ error: "Expense not found." });
  res.json({ ok: true });
}));

router.helpers = { MONTH_RE, monthRange, isValidDate, readExpense };
module.exports = router;
