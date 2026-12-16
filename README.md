# Expense Tracker (with login)

Each user signs up with a login ID and password and only sees their own expenses. Includes monthly budgets, custom categories, interactive charts, light/dark theme toggle, CSV export, PWA support, account settings, and full Vercel + GitHub readiness.

## Folders

```text
expense-tracker/
├── .github/workflows/ci.yml   GitHub Actions syntax, config, and test workflow
├── api/
│   └── index.js               Single Vercel serverless entry point for /api/*
├── server/
│   ├── app.js                 Express app, middleware, and route mounting
│   ├── server.js              Local HTTP server entry point
│   ├── db.js                  MySQL pool (SSL, DATABASE_URL, auto-schema & migrations)
│   ├── middleware.js          Login check (requireAuth) and async helper
│   ├── auth.js                Signup, login, logout, password change, account deletion
│   ├── expenses.js            Expense CRUD + monthly summary
│   ├── categories.js          Default + per-user custom categories
│   └── budgets.js             Per-user monthly budget targets
├── public/                    Static frontend (served by Vercel CDN or Express)
│   ├── index.html
│   ├── manifest.webmanifest   PWA manifest
│   ├── css/style.css
│   ├── js/api.js              fetch helper
│   ├── js/app.js              Tracker UI, interactive charts, modals, theme, CSV
│   ├── js/auth.js             Login / sign up screen
│   └── assets/favicon.svg
├── scripts/
│   ├── init-db.js             Initialize database tables & categories (npm run db:init)
│   └── check.js               JS syntax and JSON config checks (npm run check)
├── tests/
│   ├── expenses.test.js       Validation & date/month helper unit tests
│   └── routes.test.js         Express API route tests (mocked DB)
├── sql/
│   ├── schema.sql             Full local MySQL setup (creates database + tables)
│   └── tables.sql             Tables + categories only (for managed cloud MySQL)
├── vercel.json                Routes /api/* to api/index.js
├── package.json
├── .gitignore
└── .env.example
```

## Run Locally

1. Install Node.js 18+ and MySQL 8+.
2. Copy `.env.example` to `.env` and set your MySQL credentials and a long random `JWT_SECRET`.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Create the database and tables using either:
   - MySQL CLI: `mysql -u root -p < sql/schema.sql`
   - Or Node (after creating the empty database): `npm run db:init`
5. Run checks & tests:
   ```bash
   npm run check
   npm test
   ```
6. Start the server:
   ```bash
   npm start
   ```
7. Open `http://localhost:3000` (or check `http://localhost:3000/api/health`).

## Push to GitHub

`.gitignore` already excludes `node_modules/`, `.env`, and `.vercel/` so secrets are not committed.

```bash
git init
git add .
git commit -m "Complete expense tracker for GitHub and Vercel"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

## Deploy to Vercel

Vercel runs serverless functions (it does not host a local MySQL server), so you need a **cloud MySQL** database (for example TiDB Cloud Serverless, Aiven for MySQL, Railway MySQL, or AWS RDS).

1. Create a MySQL database on your cloud provider and note either:
   - `DATABASE_URL` (`mysql://user:password@host:port/dbname`), **or**
   - `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.
2. In **Vercel**, click **Add New Project** and import your GitHub repository (leave Framework Preset as **Other**).
3. Add **Environment Variables** in Vercel Project Settings:
   - `JWT_SECRET` — a long random string (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
   - Either `DATABASE_URL` **or** `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
   - `DB_SSL=true` (required by most cloud MySQL providers; add `DB_SSL_REJECT_UNAUTHORIZED=false` only if your provider uses a self-signed certificate without a CA bundle)
   - `NODE_ENV=production`
4. Click **Deploy**.
   - On the first API request, `AUTO_INIT_DB=true` (enabled by default) automatically creates the `users`, `categories`, `expenses`, and `budgets` tables (and safely migrates older `categories` schemas) and seeds the 8 default categories.
   - Alternatively, you can import `sql/tables.sql` manually in your cloud database console.
5. Visit `https://<your-project>.vercel.app/api/health` to confirm `{ "ok": true, "db": "connected" }`.

## API

| Method | URL | Purpose |
|---|---|---|
| GET | /api/health | Server & database connectivity check |
| POST | /api/auth/signup | `{ loginId, password }` create account and log in |
| POST | /api/auth/login | `{ loginId, password }` |
| POST | /api/auth/logout | Clear session cookie |
| GET | /api/auth/me | Current logged-in user |
| PUT | /api/auth/password | `{ currentPassword, newPassword }` update password |
| DELETE | /api/auth/account | `{ password }` delete account and all user data |
| GET | /api/categories | Category names visible to user (default + custom) |
| GET | /api/categories/manage | Detailed category list with `isCustom` flag |
| POST | /api/categories | `{ name }` add custom category |
| DELETE | /api/categories/:id | Delete unused custom category |
| PUT | /api/budgets/:month | `{ amount }` set/update monthly budget (`YYYY-MM`) |
| DELETE | /api/budgets/:month | Clear monthly budget |
| GET | /api/expenses?month=YYYY-MM&q=&category= | Logged-in user's expenses |
| GET | /api/expenses/summary?month=YYYY-MM | Total, count, budget, by category, last 6 months |
| POST | /api/expenses | `{ title, amount, date, category, note }` |
| PUT | /api/expenses/:id | Edit one of your expenses |
| DELETE | /api/expenses/:id | Delete one of your expenses |

## Security Notes

- Passwords are hashed with `bcryptjs`; the session JWT is stored in an `httpOnly`, `sameSite=strict` cookie (`secure` automatically enabled over HTTPS).
- Login and signup endpoints include `express-rate-limit` protection.
- Every expense, budget, and custom category query filters by `user_id` / `owner_id`, so one user can never read or change another's data.
- CSV exports neutralize formula-injection prefixes (`=`, `+`, `-`, `@`, tab, CR).
- Express is configured with `trust proxy` and security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).
