const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

// Stub db before loading expenses router so unit tests run without a MySQL server
const dbPath = require.resolve("../server/db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query: async () => [[]],
    ensureSchema: async () => {}
  }
};

const expensesRouter = require("../server/expenses");
const { monthRange, isValidDate, readExpense, MONTH_RE } = expensesRouter.helpers;

describe("expense validation helpers", () => {
  it("validates calendar dates strictly", () => {
    assert.equal(isValidDate("2026-12-16"), true);
    assert.equal(isValidDate("2024-02-29"), true);
    assert.equal(isValidDate("2025-02-29"), false);
    assert.equal(isValidDate("2026-02-30"), false);
    assert.equal(isValidDate("2026-13-01"), false);
    assert.equal(isValidDate("2026-1-5"), false);
  });

  it("computes month ranges across year boundaries", () => {
    assert.deepEqual(monthRange("2026-03"), {
      start: "2026-03-01",
      end: "2026-04-01"
    });
    assert.deepEqual(monthRange("2026-03", 5), {
      start: "2025-10-01",
      end: "2026-04-01"
    });
  });

  it("validates and normalizes expense payloads", () => {
    const valid = readExpense({
      title: "  Lunch  ",
      amount: "125.456",
      date: "2026-12-16",
      category: "Food",
      note: "  Canteen  "
    });
    assert.equal(valid.error, null);
    assert.equal(valid.title, "Lunch");
    assert.equal(valid.amount, 125.46);
    assert.equal(valid.note, "Canteen");

    assert.match(readExpense({ title: "", amount: 10, date: "2026-12-16" }).error, /Title/);
    assert.match(readExpense({ title: "A", amount: 0, date: "2026-12-16" }).error, /Amount/);
    assert.match(readExpense({ title: "A", amount: 10, date: "2026-02-30" }).error, /date/i);
    assert.match(
      readExpense({ title: "A", amount: 10, date: "2026-12-16", note: "x".repeat(201) }).error,
      /Note/
    );
  });

  it("matches YYYY-MM month strings", () => {
    assert.equal(MONTH_RE.test("2026-01"), true);
    assert.equal(MONTH_RE.test("2026-12"), true);
    assert.equal(MONTH_RE.test("2026-00"), false);
    assert.equal(MONTH_RE.test("2026-13"), false);
  });
});
