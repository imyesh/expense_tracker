/* Small helper for talking to the server */
async function api(path, options) {
  options = options || {};

  var response = await fetch("/api" + path, {
    method: options.method || "GET",
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
    credentials: "same-origin"
  });

  var data = null;
  try { data = await response.json(); } catch (e) { /* no body */ }

  if (!response.ok) {
    var error = new Error((data && data.error) || "Something went wrong.");
    error.status = response.status;
    throw error;
  }
  return data;
}
