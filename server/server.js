require("dotenv").config();

if (!process.env.JWT_SECRET) {
  console.error("Missing JWT_SECRET. Copy .env.example to .env and set it.");
  process.exit(1);
}

const app = require("./app");
const port = Number(process.env.PORT) || 3000;

app.listen(port, () => {
  console.log("Expense Tracker running at http://localhost:" + port);
});
