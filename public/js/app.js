/* Expense Tracker - front end (data comes from the API) */

var categories = [];
var expenses = [];
var editingId = null;
var selectedMonth = today().slice(0, 7);
var refreshCounter = 0;
var searchTimer = null;
var statusTimer = null;

function get(id) {
  return document.getElementById(id);
}

function money(amount) {
  return "₹" + Number(amount).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
}

function today() {
  var date = new Date();
  var month = String(date.getMonth() + 1).padStart(2, "0");
  var day = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() + "-" + month + "-" + day;
}

/* Keep text entered by the user from being treated as HTML */
function safeText(text) {
  return String(text).replace(/[&<>"']/g, function (character) {
    var replacements = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return replacements[character];
  });
}

function monthName(month, includeYear) {
  var parts = month.split("-");
  var date = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  if (includeYear) {
    return date.toLocaleString("en-IN", { month: "long", year: "numeric" });
  }
  return date.toLocaleString("en-IN", { month: "short" });
}

function setStatus(message, kind) {
  clearTimeout(statusTimer);
  var el = get("status");
  el.textContent = message || "";
  el.className = "status" + (kind ? " " + kind : "");
  if (kind === "ok" && message) {
    statusTimer = setTimeout(function () {
      el.textContent = "";
      el.className = "status";
    }, 3000);
  }
}

/* Theme toggle (light / dark) */
function effectiveTheme() {
  var explicit = document.documentElement.getAttribute("data-theme");
  if (explicit === "dark" || explicit === "light") return explicit;
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function syncThemeUI() {
  var dark = effectiveTheme() === "dark";
  var label = dark ? "Light" : "Dark";
  var buttons = document.querySelectorAll(".theme-btn");
  for (var i = 0; i < buttons.length; i++) {
    buttons[i].textContent = label;
    buttons[i].title = dark ? "Switch to light mode" : "Switch to dark mode";
  }
  var meta = get("theme-color-meta");
  if (meta) meta.setAttribute("content", dark ? "#0f1a1e" : "#1f5f8b");
}

function toggleTheme() {
  var next = effectiveTheme() === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  try { localStorage.setItem("theme", next); } catch (e) {}
  syncThemeUI();
}

document.addEventListener("click", function (event) {
  if (event.target && event.target.classList.contains("theme-btn")) {
    toggleTheme();
  }
});
syncThemeUI();

/* Called after a successful login or sign up */
async function startApp(user) {
  get("auth").hidden = true;
  get("app").hidden = false;
  get("who").textContent = user.loginId;
  get("search").value = "";
  selectedMonth = today().slice(0, 7);
  get("month").value = selectedMonth;

  try {
    categories = await api("/categories");
    fillCategories();
    resetForm();
    await refresh();
  } catch (error) {
    handleError(error);
  }
}

function handleError(error) {
  if (error.status === 401) {
    showAuth();
  } else {
    setStatus(error.message, "err");
  }
}

function fillCategories() {
  var previousFilter = get("filter-cat").value;
  var previousFormCat = get("form").elements.category.value;
  var options = "";
  for (var i = 0; i < categories.length; i++) {
    options += '<option value="' + safeText(categories[i]) + '">' +
      safeText(categories[i]) + "</option>";
  }
  get("form").elements.category.innerHTML = options;
  get("filter-cat").innerHTML = '<option value="">All categories</option>' + options;

  if (previousFormCat && categories.indexOf(previousFormCat) !== -1) {
    get("form").elements.category.value = previousFormCat;
  }
  if (previousFilter && categories.indexOf(previousFilter) !== -1) {
    get("filter-cat").value = previousFilter;
  }
}

/* Load this user's expenses and summary for the selected month */
async function refresh(toastMessage) {
  var thisRefresh = ++refreshCounter;
  var searchVal = get("search").value.trim();
  var catVal = get("filter-cat").value;
  var query = new URLSearchParams({
    month: selectedMonth,
    q: searchVal,
    category: catVal
  });

  if (!toastMessage) setStatus("Loading...", "");

  try {
    var results = await Promise.all([
      api("/expenses?" + query.toString()),
      api("/expenses/summary?month=" + selectedMonth)
    ]);
    if (thisRefresh !== refreshCounter) return; // a newer request replaced this one

    expenses = results[0];
    showSummary(results[1], catVal);
    showFilterSummary(expenses, searchVal, catVal);
    showTransactionList(expenses);
    setStatus(toastMessage || "", toastMessage ? "ok" : "");
  } catch (error) {
    handleError(error);
  }
}

function showSummary(summary, activeCategory) {
  get("total-label").textContent = "Spent in " + monthName(selectedMonth, true);
  get("total").textContent = money(summary.total);
  get("count").textContent = summary.count
    ? summary.count + (summary.count === 1 ? " transaction" : " transactions")
    : "Nothing logged yet";

  showBudget(summary.total, summary.budget);
  showCategoryChart(summary.byCategory, activeCategory);
  showMonthChart(summary.trend);
}

function showBudget(total, budget) {
  var textEl = get("budget-text");
  var trackEl = get("budget-track");
  var fillEl = get("budget-fill");
  var editBtn = get("budget-edit-btn");
  var clearBtn = get("budget-clear-btn");

  get("budget-form").hidden = true;

  if (!budget || budget <= 0) {
    textEl.textContent = "No monthly budget set";
    textEl.className = "budget-text";
    trackEl.hidden = true;
    editBtn.textContent = "Set budget";
    clearBtn.hidden = true;
    return;
  }

  var pct = Math.round((total / budget) * 100);
  var remaining = budget - total;
  trackEl.hidden = false;
  fillEl.style.width = Math.min(100, (total / budget) * 100) + "%";
  fillEl.className = "budget-fill" + (total > budget ? " over" : pct >= 80 ? " warn" : "");

  if (remaining < 0) {
    textEl.textContent = "Budget " + money(budget) + " · Over by " + money(Math.abs(remaining)) + " (" + pct + "%)";
    textEl.className = "budget-text over";
  } else {
    textEl.textContent = "Budget " + money(budget) + " · " + pct + "% used · " + money(remaining) + " left";
    textEl.className = "budget-text";
  }

  editBtn.textContent = "Edit";
  clearBtn.hidden = false;
  get("budget-input").value = budget;
}

function showCategoryChart(list, activeCategory) {
  var biggest = 1;
  var html = "";

  for (var i = 0; i < list.length; i++) {
    if (list[i].total > biggest) biggest = list[i].total;
  }

  for (var i = 0; i < list.length; i++) {
    var width = list[i].total / biggest * 100;
    var active = activeCategory && list[i].category === activeCategory ? " active" : "";
    var catEsc = safeText(list[i].category);
    html += '<div class="bar-row' + active + '" role="button" tabindex="0" data-cat="' + catEsc + '">' +
      "<span>" + catEsc + "</span>" +
      '<div class="bar-track"><div class="bar-fill" style="width:' + width + '%"></div></div>' +
      '<span class="num">' + money(list[i].total) + "</span></div>";
  }

  get("breakdown").innerHTML = html ||
    '<p class="empty">Add an expense to see where your money goes.</p>';
}

function showMonthChart(trend) {
  var biggest = 1;
  var html = "";

  for (var i = 0; i < trend.length; i++) {
    if (trend[i].total > biggest) biggest = trend[i].total;
  }

  for (var i = 0; i < trend.length; i++) {
    var height = trend[i].total / biggest * 120;
    var current = trend[i].month === selectedMonth ? " current" : "";
    html += '<div class="trend-col' + current + '" role="button" tabindex="0" data-month="' +
      safeText(trend[i].month) + '" title="' + monthName(trend[i].month, true) + ": " + money(trend[i].total) + '">' +
      '<div class="col-bar" style="height:' + height + 'px"></div>' +
      "<small>" + monthName(trend[i].month, false) + "</small></div>";
  }

  get("trend").innerHTML = html;
}

function showFilterSummary(list, searchVal, catVal) {
  var el = get("filter-summary");
  if (!searchVal && !catVal) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  var sum = 0;
  for (var i = 0; i < list.length; i++) {
    sum += Number(list[i].amount);
  }
  el.hidden = false;
  el.textContent = "Showing " + list.length + (list.length === 1 ? " match" : " matches") +
    " · Subtotal " + money(sum);
}

function showTransactionList(list) {
  var html = "";

  for (var i = 0; i < list.length; i++) {
    var expense = list[i];
    html += '<li class="item">' +
      '<div><div class="item-title">' + safeText(expense.title) + "</div>" +
      '<div class="item-meta">' + safeText(expense.category) + " &middot; " +
      safeText(expense.date) +
      (expense.note ? " &middot; " + safeText(expense.note) : "") +
      "</div></div>" +
      '<div class="item-amt">' + money(expense.amount) + "</div>" +
      '<div class="item-actions">' +
      '<button data-edit="' + expense.id + '">Edit</button>' +
      '<button class="del" data-del="' + expense.id + '">Delete</button>' +
      "</div></li>";
  }

  get("list").innerHTML = html ||
    '<li class="empty">No expenses match. Add one with the form.</li>';
}

function resetForm() {
  editingId = null;
  get("form").reset();
  get("form").elements.date.value = today();
  get("form-title").textContent = "Add expense";
  get("submit").textContent = "Add expense";
  get("cancel").hidden = true;
  get("error").textContent = "";
}

/* Add a new expense or save changes to an old one */
get("form").addEventListener("submit", async function (event) {
  event.preventDefault();

  var form = get("form");
  var body = {
    title: form.elements.title.value.trim(),
    amount: Number(form.elements.amount.value),
    date: form.elements.date.value,
    category: form.elements.category.value,
    note: form.elements.note.value.trim()
  };

  if (!body.title) { get("error").textContent = "Title is required."; return; }
  if (!Number.isFinite(body.amount) || body.amount <= 0) {
    get("error").textContent = "Amount must be greater than 0.";
    return;
  }
  if (!body.date) { get("error").textContent = "Pick a date."; return; }

  get("submit").disabled = true;
  var wasEdit = editingId !== null;
  try {
    if (wasEdit) {
      await api("/expenses/" + editingId, { method: "PUT", body: body });
    } else {
      await api("/expenses", { method: "POST", body: body });
    }
    resetForm();
    var msg = wasEdit ? "Expense updated." : "Expense added.";
    if (body.date.slice(0, 7) !== selectedMonth) {
      setMonth(body.date.slice(0, 7), msg);
    } else {
      refresh(msg);
    }
  } catch (error) {
    if (error.status === 401) showAuth();
    else get("error").textContent = error.message;
  } finally {
    get("submit").disabled = false;
  }
});

/* Edit or delete an expense */
get("list").addEventListener("click", async function (event) {
  var editId = event.target.getAttribute("data-edit");
  var deleteId = event.target.getAttribute("data-del");

  if (editId) {
    for (var i = 0; i < expenses.length; i++) {
      if (String(expenses[i].id) === editId) {
        var form = get("form");
        form.elements.title.value = expenses[i].title;
        form.elements.amount.value = expenses[i].amount;
        form.elements.date.value = expenses[i].date;
        form.elements.category.value = expenses[i].category;
        form.elements.note.value = expenses[i].note || "";

        editingId = editId;
        get("form-title").textContent = "Edit expense";
        get("submit").textContent = "Save changes";
        get("cancel").hidden = false;
        form.elements.title.focus();
        break;
      }
    }
  }

  if (deleteId && confirm("Delete this expense?")) {
    try {
      await api("/expenses/" + deleteId, { method: "DELETE" });
      if (editingId === deleteId) resetForm();
      refresh("Expense deleted.");
    } catch (error) {
      handleError(error);
    }
  }
});

/* Interactive charts: click or press Enter/Space */
function activateCategoryBar(el) {
  var cat = el && el.getAttribute("data-cat");
  if (!cat) return;
  var filter = get("filter-cat");
  filter.value = filter.value === cat ? "" : cat;
  refresh();
}

get("breakdown").addEventListener("click", function (event) {
  activateCategoryBar(event.target.closest("[data-cat]"));
});
get("breakdown").addEventListener("keydown", function (event) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    activateCategoryBar(event.target.closest("[data-cat]"));
  }
});

function activateTrendCol(el) {
  var month = el && el.getAttribute("data-month");
  if (month && month !== selectedMonth) setMonth(month);
}

get("trend").addEventListener("click", function (event) {
  activateTrendCol(event.target.closest("[data-month]"));
});
get("trend").addEventListener("keydown", function (event) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    activateTrendCol(event.target.closest("[data-month]"));
  }
});

/* Monthly budget controls */
get("budget-edit-btn").addEventListener("click", function () {
  get("budget-form").hidden = false;
  get("budget-input").focus();
});

get("budget-cancel-btn").addEventListener("click", function () {
  get("budget-form").hidden = true;
});

get("budget-form").addEventListener("submit", async function (event) {
  event.preventDefault();
  var val = Number(get("budget-input").value);
  if (!Number.isFinite(val) || val <= 0) {
    setStatus("Budget must be greater than 0.", "err");
    return;
  }
  try {
    await api("/budgets/" + selectedMonth, { method: "PUT", body: { amount: val } });
    get("budget-form").hidden = true;
    refresh("Budget saved.");
  } catch (error) {
    handleError(error);
  }
});

get("budget-clear-btn").addEventListener("click", async function () {
  try {
    await api("/budgets/" + selectedMonth, { method: "DELETE" });
    get("budget-input").value = "";
    refresh("Budget cleared.");
  } catch (error) {
    handleError(error);
  }
});

/* Custom categories modal */
async function loadManageCategories() {
  var rows = await api("/categories/manage");
  var html = "";
  for (var i = 0; i < rows.length; i++) {
    var item = rows[i];
    html += "<li><span>" + safeText(item.name) + "</span>" +
      (item.isCustom
        ? '<button type="button" class="link-btn" data-del-cat="' + item.id + '">Delete</button>'
        : '<span class="cat-tag">Default</span>') +
      "</li>";
  }
  get("cat-list").innerHTML = html;
}

get("manage-cats-btn").addEventListener("click", async function () {
  get("cat-error").textContent = "";
  get("cat-name-input").value = "";
  get("cat-dialog").showModal();
  try {
    await loadManageCategories();
  } catch (error) {
    get("cat-error").textContent = error.message;
  }
});

get("cat-form").addEventListener("submit", async function (event) {
  event.preventDefault();
  var name = get("cat-name-input").value.trim();
  if (!name) {
    get("cat-error").textContent = "Enter a category name.";
    return;
  }
  get("cat-error").textContent = "";
  try {
    await api("/categories", { method: "POST", body: { name: name } });
    get("cat-name-input").value = "";
    categories = await api("/categories");
    fillCategories();
    await loadManageCategories();
    setStatus("Category added.", "ok");
  } catch (error) {
    get("cat-error").textContent = error.message;
  }
});

get("cat-list").addEventListener("click", async function (event) {
  var id = event.target.getAttribute("data-del-cat");
  if (!id) return;
  get("cat-error").textContent = "";
  try {
    await api("/categories/" + id, { method: "DELETE" });
    categories = await api("/categories");
    fillCategories();
    await loadManageCategories();
    setStatus("Category removed.", "ok");
  } catch (error) {
    get("cat-error").textContent = error.message;
  }
});

/* Account settings modal */
get("account-btn").addEventListener("click", function () {
  get("password-form").reset();
  get("delete-account-form").reset();
  get("pw-msg").textContent = "";
  get("pw-msg").className = "error";
  get("del-acc-err").textContent = "";
  get("account-dialog").showModal();
});

get("password-form").addEventListener("submit", async function (event) {
  event.preventDefault();
  var form = get("password-form");
  var msg = get("pw-msg");
  msg.className = "error";
  var currentPassword = form.elements.currentPassword.value;
  var newPassword = form.elements.newPassword.value;
  var confirmPassword = form.elements.confirmPassword.value;

  if (newPassword.length < 6) {
    msg.textContent = "New password must be at least 6 characters.";
    return;
  }
  if (newPassword !== confirmPassword) {
    msg.textContent = "New passwords do not match.";
    return;
  }

  try {
    await api("/auth/password", {
      method: "PUT",
      body: { currentPassword: currentPassword, newPassword: newPassword }
    });
    form.reset();
    msg.className = "error ok";
    msg.textContent = "Password updated.";
  } catch (error) {
    msg.textContent = error.message;
  }
});

get("delete-account-form").addEventListener("submit", async function (event) {
  event.preventDefault();
  var form = get("delete-account-form");
  var err = get("del-acc-err");
  var password = form.elements.password.value;
  if (!password) {
    err.textContent = "Enter your password to confirm.";
    return;
  }
  if (!confirm("Permanently delete your account and all your expense data?")) return;

  try {
    await api("/auth/account", { method: "DELETE", body: { password: password } });
    get("account-dialog").close();
    showAuth();
    get("auth-error").textContent = "Account deleted.";
  } catch (error) {
    err.textContent = error.message;
  }
});

/* Dialog close buttons + backdrop click + Escape to cancel edit */
document.addEventListener("click", function (event) {
  var closeId = event.target.getAttribute && event.target.getAttribute("data-close");
  if (closeId) {
    get(closeId).close();
  }
  if (event.target && event.target.tagName === "DIALOG") {
    event.target.close();
  }
});

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && editingId !== null && !document.querySelector("dialog[open]")) {
    resetForm();
  }
});

/* Month controls */
function setMonth(month, toastMessage) {
  selectedMonth = month;
  get("month").value = month;
  refresh(toastMessage);
}

function moveMonth(change) {
  var parts = selectedMonth.split("-");
  var date = new Date(Number(parts[0]), Number(parts[1]) - 1 + change, 1);
  setMonth(date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0"));
}

get("prev").addEventListener("click", function () { moveMonth(-1); });
get("next").addEventListener("click", function () { moveMonth(1); });
get("month").addEventListener("change", function () {
  if (get("month").value) setMonth(get("month").value);
});

get("search").addEventListener("input", function () {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(function () { refresh(); }, 250);
});
get("filter-cat").addEventListener("change", function () { refresh(); });
get("cancel").addEventListener("click", resetForm);

function csvCell(value) {
  var str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return '"' + str.replace(/"/g, '""') + '"';
}

/* Download the expenses currently shown as a CSV file */
get("export").addEventListener("click", function () {
  var rows = [["Date", "Title", "Category", "Amount", "Note"]];

  for (var i = 0; i < expenses.length; i++) {
    rows.push([
      expenses[i].date, expenses[i].title, expenses[i].category,
      Number(expenses[i].amount).toFixed(2), expenses[i].note || ""
    ]);
  }

  var csv = rows.map(function (row) {
    return row.map(csvCell).join(",");
  }).join("\r\n");

  var file = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  var link = document.createElement("a");
  var url = URL.createObjectURL(file);

  link.href = url;
  link.download = "expenses-" + selectedMonth + ".csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
});
