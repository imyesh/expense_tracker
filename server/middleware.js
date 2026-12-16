const jwt = require("jsonwebtoken");

// Lets async route handlers send errors to the error handler
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Blocks requests that are not logged in. Sets req.user = { id, loginId }
function requireAuth(req, res, next) {
  if (!process.env.JWT_SECRET) {
    return res.status(500).json({ error: "Server misconfigured: JWT_SECRET is not set." });
  }
  try {
    const payload = jwt.verify(req.cookies.token || "", process.env.JWT_SECRET);
    req.user = { id: payload.id, loginId: payload.loginId };
    next();
  } catch (e) {
    res.status(401).json({ error: "Please log in." });
  }
}

module.exports = { wrap, requireAuth };
