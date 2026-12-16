/* Sign up / Log in screen */

var authMode = "login";

function setAuthMode(mode) {
  authMode = mode;
  var signup = mode === "signup";
  get("tab-login").className = signup ? "" : "on";
  get("tab-signup").className = signup ? "on" : "";
  get("confirm-wrap").hidden = !signup;
  get("auth-submit").textContent = signup ? "Create account" : "Log in";
  get("auth-form").elements.password.autocomplete = signup ? "new-password" : "current-password";
  get("auth-error").textContent = "";
}

/* Show the login screen and forget the previous user's data */
function showAuth() {
  expenses = [];
  editingId = null;
  get("app").hidden = true;
  get("auth").hidden = false;
  get("auth-form").reset();
  setAuthMode("login");
  get("auth-form").elements.username.focus();
}

async function logOut() {
  try { await api("/auth/logout", { method: "POST" }); } catch (e) { /* ignore */ }
  showAuth();
}

get("tab-login").addEventListener("click", function () { setAuthMode("login"); });
get("tab-signup").addEventListener("click", function () { setAuthMode("signup"); });
get("logout").addEventListener("click", logOut);

get("auth-form").addEventListener("submit", async function (event) {
  event.preventDefault();

  var form = get("auth-form");
  var error = get("auth-error");
  var loginId = form.elements.username.value.trim().toLowerCase();
  var password = form.elements.password.value;

  if (!/^[a-z0-9_.-]{3,30}$/.test(loginId)) {
    error.textContent = "Login ID: 3-30 letters, numbers, dot, dash or underscore.";
    return;
  }
  if (authMode === "signup") {
    if (password.length < 6) { error.textContent = "Password must be at least 6 characters."; return; }
    if (password !== form.elements.confirm.value) { error.textContent = "Passwords do not match."; return; }
  }

  get("auth-submit").disabled = true;
  try {
    var data = await api("/auth/" + authMode, {
      method: "POST",
      body: { loginId: loginId, password: password }
    });
    form.reset();
    startApp(data.user);
  } catch (e) {
    error.textContent = e.message;
  } finally {
    get("auth-submit").disabled = false;
  }
});

/* On page load: already logged in (cookie)? Go straight to the tracker. */
api("/auth/me")
  .then(function (data) { startApp(data.user); })
  .catch(function (err) {
    showAuth();
    if (err && err.status && err.status !== 401) {
      get("auth-error").textContent = err.message;
    } else if (err && !err.status) {
      get("auth-error").textContent = "Cannot reach the server.";
    }
  });
