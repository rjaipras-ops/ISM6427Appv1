// itoured.com/team: the roster (team/roster.json, generated from .claude/agents) and "Ask the whole team"
// (POST /api/team/ask, netlify/lib/team.mjs).
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  // "UX designer" -> "UX", "MLS feed engineer" -> "MLS", "Security expert" -> "SE".
  var initials = function (t) {
    var words = t.replace(/\(.*\)/, "").split(/[\s-]+/).filter(Boolean);
    if (/^[A-Z]{2,3}$/.test(words[0])) return words[0];
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return words.slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join("");
  };
  var titles = {};

  fetch("/team/roster.json").then(function (r) { return r.json(); }).then(function (d) {
    var groups = [];
    d.agents.forEach(function (a) {
      titles[a.name] = a.title;
      var g = groups.find(function (x) { return x.name === a.group; });
      if (!g) groups.push(g = { name: a.group, agents: [] });
      g.agents.push(a);
      if (a.name !== "orchestrator") $("#askTo").insertAdjacentHTML("beforeend", '<option value="' + esc(a.name) + '">only the ' + esc(a.title) + "</option>");
    });
    $("#roster").innerHTML = groups.map(function (g) {
      return '<section class="group"><h2>' + esc(g.name) + '</h2><div class="cards">' + g.agents.map(function (a) {
        return '<article class="card' + (a.readOnly ? " ro" : "") + '" id="agent-' + esc(a.name) + '">' +
          '<div class="mono" aria-hidden="true">' + esc(initials(a.title)) + "</div>" +
          "<h3>" + esc(a.title) + ' <span class="model ' + esc(a.model) + '" title="Claude model this agent runs on in Claude Code">' + esc(a.model) + "</span>" +
          (a.readOnly ? ' <span class="badge-ro">Read-only: reviews, never edits</span>' : "") + "</h3>" +
          '<p class="persona">' + esc(a.personality) + "</p>" +
          '<p class="desc">' + esc(a.description) + "</p>" +
          '<div class="card-links"><a href="' + esc(a.file) + '">Instructions</a>' +
          (a.knowledge.length ? '<a href="' + esc(a.knowledge[0]) + '">Notes</a>' : "") +
          (a.name !== "orchestrator" ? '<button type="button" data-ask="' + esc(a.name) + '">Ask only this agent</button>' : "") + "</div></article>";
      }).join("") + "</div></section>";
    }).join("");
  }).catch(function () { $("#roster").innerHTML = '<p class="err">The team list didn\'t load. Try reloading the page.</p>'; });

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-ask]");
    if (b) { $("#askTo").value = b.dataset.ask; $("#question").focus(); $(".ask").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    var ex = e.target.closest("#examples button");
    if (ex) { $("#question").value = ex.textContent; $("#askTo").value = ""; ask(); }
  });
  $("#askForm").addEventListener("submit", function (e) { e.preventDefault(); ask(); });
  $("#question").addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); ask(); } });

  var busy = false;
  function ask() {
    var q = $("#question").value.trim(), only = $("#askTo").value;
    if (busy || q.length < 5) { $("#question").focus(); return; }
    busy = true; $("#askBtn").disabled = true;
    var out = $("#answer");
    out.hidden = false;
    out.innerHTML = '<p class="status"><span class="spin" aria-hidden="true"></span>' + (only ? "Asking the " + esc(titles[only] || only) + "…" : "The orchestrator is picking the right agents, then they'll answer together…") + "</p>";
    fetch("/api/team/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q, agent: only || undefined }) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
      .then(function (res) {
        if (!res.ok) throw new Error(res.status === 410 ? "This demo has ended." : res.status === 429 ? "The team has answered its share of questions for today. Please try again tomorrow." : res.status === 503 ? "The team chat isn't switched on right now." : "The team couldn't answer just now. Please try again.");
        var d = res.d;
        var routing = d.experts.length ? '<p class="routing">' + (only ? "Answered by" : "The orchestrator asked") + " " + d.experts.map(function (x) { return '<span class="chip">' + esc(x.title) + "</span>"; }).join(" ") + "</p>" : "";
        var combined = '<div class="combined"><b>' + (d.experts.length > 1 ? "The team's answer" : d.declined ? "The team" : esc((d.experts[0] && d.experts[0].title) || "Answer")) + "</b>" + esc(d.answer) + "</div>";
        var each = d.experts.length > 1 ? '<div class="expert-answers">' + d.experts.map(function (x) {
          return '<div class="expert-answer"><h3>' + esc(x.title) + ' <span class="model ' + esc(x.model) + '">' + esc(x.model) + "</span></h3>" +
            (x.why ? '<p class="why">Why: ' + esc(x.why) + "</p>" : "") + "<p>" + esc(x.answer) + "</p></div>";
        }).join("") + "</div>" : "";
        out.innerHTML = routing + combined + each;
      })
      .catch(function (err) { out.innerHTML = '<p class="err">' + esc(err.message) + "</p>"; })
      .then(function () { busy = false; $("#askBtn").disabled = false; });
  }
})();
