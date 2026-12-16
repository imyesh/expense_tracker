const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

process.env.JWT_SECRET = "test-jwt-secret-for-unit-tests";
process.env.AUTO_INIT_DB = "false";

let mockHandler = async () => [[]];
const dbPath = require.resolve("../server/db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query: (sql, params) => mockHandler(sql, params),
    ensureSchema: async () => {},
    getConnection: async () => ({
      beginTransaction: async () => {},
      query: (sql, params) => mockHandler(sql, params),
      commit: async () => {},
      rollback: async () => {},
      release: () => {}
    })
  }
};

const app = require("../server/app");

let server;
let baseUrl;

describe("API routes", () => {
  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    mockHandler = async () => [[]];
  });

  it("responds on /api/health", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, db: "connected" });
  });

  it("blocks unauthenticated expense access", async () => {
    const res = await fetch(`${baseUrl}/api/expenses?month=2026-12`);
    assert.equal(res.status, 401);
  });

  it("allows signup and authenticated requests with cookie", async () => {
    mockHandler = async (sql) => {
      if (sql.startsWith("INSERT INTO users")) {
        return [{ insertId: 7 }];
      }
      if (sql.startsWith("SELECT name FROM categories")) {
        return [[{ name: "Food" }, { name: "Pets" }]];
      }
      if (sql.startsWith("INSERT INTO budgets")) {
        return [{ affectedRows: 1 }];
      }
      return [[]];
    };

    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ loginId: "tester_1", password: "password123" })
    });
    assert.equal(signupRes.status, 201);
    const cookie = signupRes.headers.get("set-cookie").split(";")[0];
    assert.match(cookie, /^token=/);

    const catRes = await fetch(`${baseUrl}/api/categories`, {
      headers: { Cookie: cookie }
    });
    assert.equal(catRes.status, 200);
    assert.deepEqual(await catRes.json(), ["Food", "Pets"]);

    const badExp = await fetch(`${baseUrl}/api/expenses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ title: "Coffee", amount: 50, date: "2026-02-30", category: "Food" })
    });
    assert.equal(badExp.status, 400);

    const budgetRes = await fetch(`${baseUrl}/api/budgets/2026-12`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ amount: 5000 })
    });
    assert.equal(budgetRes.status, 200);
    assert.deepEqual(await budgetRes.json(), { month: "2026-12", amount: 5000 });
  });

  it("returns 404 for unknown API paths", async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
  });
});
