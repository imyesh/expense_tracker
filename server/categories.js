const express = require("express");
const db = require("./db");
const { wrap } = require("./middleware");

const router = express.Router();

// GET /api/categories -> array of names visible to this user
router.get("/", wrap(async (req, res) => {
  const [rows] = await db.query(
    "SELECT name FROM categories WHERE owner_id IN (0, ?) ORDER BY owner_id ASC, id ASC",
    [req.user.id]
  );
  res.json(rows.map((r) => r.name));
}));

// GET /api/categories/manage -> detailed list for custom category management
router.get("/manage", wrap(async (req, res) => {
  const [rows] = await db.query(
    "SELECT id, owner_id, name FROM categories WHERE owner_id IN (0, ?) ORDER BY owner_id ASC, id ASC",
    [req.user.id]
  );
  res.json(rows.map((r) => ({
    id: r.id,
    name: r.name,
    isCustom: Number(r.owner_id) !== 0
  })));
}));

// POST /api/categories -> create a custom category for the logged-in user
router.post("/", wrap(async (req, res) => {
  const name = String(req.body.name || "").trim().replace(/\s+/g, " ");
  if (!name || name.length > 30) {
    return res.status(400).json({ error: "Category name must be 1 to 30 characters." });
  }

  const [existing] = await db.query(
    "SELECT id FROM categories WHERE owner_id IN (0, ?) AND LOWER(name) = LOWER(?) LIMIT 1",
    [req.user.id, name]
  );
  if (existing.length) {
    return res.status(409).json({ error: "That category already exists." });
  }

  const [result] = await db.query(
    "INSERT INTO categories (owner_id, name) VALUES (?, ?)",
    [req.user.id, name]
  );
  res.status(201).json({ id: result.insertId, name, isCustom: true });
}));

// DELETE /api/categories/:id -> delete a user-owned custom category if unused
router.delete("/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid category id." });
  }

  const [owned] = await db.query(
    "SELECT id FROM categories WHERE id = ? AND owner_id = ?",
    [id, req.user.id]
  );
  if (!owned.length) {
    return res.status(404).json({ error: "Custom category not found." });
  }

  const [used] = await db.query(
    "SELECT 1 FROM expenses WHERE user_id = ? AND category_id = ? LIMIT 1",
    [req.user.id, id]
  );
  if (used.length) {
    return res.status(409).json({ error: "Cannot delete a category that is used by existing expenses." });
  }

  await db.query("DELETE FROM categories WHERE id = ? AND owner_id = ?", [id, req.user.id]);
  res.json({ ok: true });
}));

module.exports = router;
