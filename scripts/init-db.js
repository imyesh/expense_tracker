require("dotenv").config();
const db = require("../server/db");

async function main() {
  try {
    await db.ensureSchema({ force: true });
    console.log("Database schema and default categories are ready.");
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error("Failed to initialize database:", err.message);
  process.exit(1);
});
