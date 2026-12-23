// Reports script errors that happen in this visitor's browser, so the site owner sees them under
// Admin > Site health (netlify/lib/errors.mjs). Loaded before everything else so even a page that fails to
// start is reported. Anonymous: only the error message, where in the code, the kind of page and the language;
// never what the visitor typed or the page's full address. At most 5 different errors per page visit.
(function () {
  var sent = 0, seen = {}, queue = Promise.resolve(); // one report at a time, so two errors at once are both kept
  var NOISE = /ResizeObserver loop|^Script error\.?$|AbortError|TimeoutError|The user aborted|cancelled|canceled/i;
  function pageKind() {
    var h = location.hash, p = location.pathname;
    if (/^#\/home\//.test(h) || /^\/homes\//.test(p)) return "listing";
    if (/^#\/map\//.test(h)) return "map";
    if (/^#\/saved/.test(h)) return "saved";
    if (/^#\/my-tours/.test(h)) return "tours";
    if (/^#\/my-reviews/.test(h)) return "reviews";
    if (/^#\/(lookup|mls-search)/.test(h)) return "lookup";
    if (/^#\/admin/.test(h)) return "admin";
    if (p === "/" || p === "/index.html") return "search";
    return "page";
  }
  function report(kind, msg, src, line) {
    try {
      msg = String(msg || "").slice(0, 300);
      src = String(src || "");
      if (sent >= 5 || !msg || NOISE.test(msg)) return;
      // Only this site's own code (not browser extensions, maps or sign-in scripts from other sites).
      if (src && src.indexOf(location.origin) !== 0) return;
      if (/\/\.netlify\//.test(src)) return; // Netlify's own scripts (its visitor speed monitor), not this site's code
      var key = kind + msg + src + line;
      if (seen[key]) return;
      seen[key] = 1; sent++;
      window.__touredErrors = (window.__touredErrors || 0) + 1; // for the visit steps (js/journey.js)
      window.__touredErrorMsg = window.__touredErrorMsg || msg; // the first one: what went wrong in this visit
      var body = JSON.stringify({ kind: kind, msg: msg, src: src, line: line || 0, page: pageKind(), lang: document.documentElement.lang === "es" ? "es" : "en" });
      queue = queue.then(function () {
        return fetch("/api/errors", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: body });
      }).catch(function () {});
    } catch (e) { /* never let reporting cause an error */ }
  }
  window.addEventListener("error", function (e) {
    if (e.target && e.target !== window) return; // a missing image is not a script error
    report("error", e.message, e.filename, e.lineno);
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason || {};
    var at = String(r.stack || "").match(/(https?:\/\/[^\s)]+?):(\d+):\d+/);
    // Something that isn't an Error (it would read "[object Object]"): say what it was, with its field names only.
    var msg = r.message || String(r);
    if (msg === "[object Object]") { try { msg = "Failed with a non-error value (" + ((r.constructor && r.constructor.name) || "Object") + ": " + (Object.keys(r).slice(0, 6).join(", ") || "no fields") + ")"; } catch (x) {} }
    report("promise", msg, at ? at[1] : location.origin + "/", at ? Number(at[2]) : 0);
  });
})();
