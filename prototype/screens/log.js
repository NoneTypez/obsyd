/* Module 8: log (LG-01…LG-04). Run events, audit records, event details in a right panel, CSV export.
   R4 / O2 / O4, ADR 0004, 0006. A record never contains a key, a password or a secret. Demo assumptions are listed in data.js (module 8 block). */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc;
  var money = function (c) { return f.usd(c); };
  var L = D.logEvents, A = D.auditEvents;
  var LEVELS = ["all", "info", "warn", "error"];
  /* level: always a word and an icon, never colour alone */
  var LVL = { info: ["", "info"], warn: ["stopped", "alert"], error: ["failed", "alert"] };
  var lvlPill = function (l) { return u.pill(LVL[l][0], t("rn.lvl." + l), LVL[l][1]); };
  /* the run card each run opens (one card per state in the reference) */
  var CARD = { r1: "running", r2: "running", h1: "stopped-limit", h2: "done", h6: "failed" };
  var cardOf = function (id) { return CARD[id] || "done"; };
  var when = function (iso) { return new Intl.DateTimeFormat(O.lang === "ru" ? "ru-RU" : "en-US", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false }).format(new Date(iso)); };
  var skel = function (n) { var r = ""; for (var i = 0; i < n; i++) { r += '<div class="skelrow lg__skel"><span class="skeleton" style="--sk:30%"></span><span class="skeleton" style="--sk:60%"></span><span class="skeleton" style="--sk:50%"></span><span class="skeleton" style="--sk:40%"></span><span class="skeleton" style="--sk:90%"></span></div>'; } return r; };
  var errorBox = function (title, text) { return '<div class="empty empty--page">' + u.ic("alert") + '<p class="empty__title">' + t(title) + '</p><p class="muted">' + t(text) + "</p>" + u.btn({ icon: "refresh", text: t("common.button.retry") }) + "</div>"; };
  var emptyBox = function (icon, title, text) { return '<div class="empty empty--page">' + u.ic(icon) + '<p class="empty__title">' + t(title) + '</p><p class="muted lg__emptytext">' + t(text) + "</p></div>"; };
  var search = function () { return '<div class="input-wrap pr__search">' + u.ic("search", "icon--sm") + '<input class="input input--search" type="search" placeholder="' + esc(t("lg.search")) + '" aria-label="' + esc(t("lg.search")) + '"></div>'; };
  /* run filter: a real filter through the URL (`run=<id>`), the option "all" clears it */
  var pickRun = function (label, ids, current, nameOf) {
    return '<div class="select-wrap lg__select"><select class="input" data-param-key="run" aria-label="' + esc(label) + '"><option value="all">' + esc(t("lg.all.runs")) + "</option>" +
      ids.map(function (id) { return '<option value="' + id + '"' + (id === current ? " selected" : "") + ">" + esc(nameOf(id)) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div>";
  };
  var pick = function (label, options) { return '<div class="select-wrap lg__select"><select class="input" aria-label="' + esc(label) + '">' + options.map(function (o) { return "<option>" + esc(o) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div>"; };

  /* message of an event: run events use the strings of the run card, tile events use the dashboard strings (same text on both) */
  function text(e) {
    if (e.tile) { return O.tileText(e.key, e.runLabel, e.vars); }
    var vars = Object.assign({}, e.vars);
    if (vars.err) { vars.err = t("rn.err." + vars.err); }
    ["limit", "spent"].forEach(function (k) { if (typeof vars[k] === "number") { vars[k] = money(vars[k]); } });
    return t("rn.ev." + e.key, vars);
  }
  /* name of a run for the filter: from its events, else from the run list (a run with no events still can be opened from the runs screen) */
  var runLabelOf = function (src) {
    return function (id) {
      var ev = src.filter(function (e) { return e.run === id; })[0], r = D.runList.active.concat(D.runList.normal).filter(function (x) { return x.id === id; })[0];
      return ev ? ev.runLabel : (r ? r.project + " · " + r.plugin : id);
    };
  };
  var runName = function (e) { return e.run ? e.runLabel : t("lg.system"); };

  /* ---------- LG-01: run events ---------- */
  function eventRow(e) {
    var msg = text(e), run = runName(e);
    return '<tr data-row><td>' + (e.unread ? u.pill("", t("lg.new"), "info") : "") + '</td><td class="muted lg__time">' + esc(when(e.iso)) + '</td><td class="' + (e.run ? "" : "muted") + '"><span class="ellipsis" title="' + esc(run) + '">' + esc(run) + "</span></td><td>" + lvlPill(e.level) + '</td><td class="mono muted"><span class="ellipsis">' + esc(e.step || t("lg.none")) + '</span></td><td><button type="button" class="rowlink" data-overlay="log-event" data-target="' + e.id + '" aria-label="' + esc(t("lg.row.open")) + '"><span class="ellipsis" title="' + esc(msg) + '">' + esc(msg) + "</span></button></td></tr>";
  }
  function runsTable(list, dir) {
    var head = '<thead><tr><th class="lgc-new"><span class="sr-only">' + t("lg.col.new") + '</span></th><th class="lgc-time" aria-sort="' + (dir === "asc" ? "ascending" : "descending") + '"><button type="button" class="lg__sort" id="sort-time" data-keep data-dir="' + dir + '" data-param="sort=' + (dir === "asc" ? "desc" : "asc") + '" aria-label="' + esc(t(dir === "asc" ? "lg.sort.asc" : "lg.sort.desc")) + '">' + t("lg.col.time") + u.ic("chevron-down", "icon--sm") + '</button></th><th class="lgc-run">' + t("lg.col.run") + '</th><th class="lgc-level">' + t("lg.col.level") + '</th><th class="lgc-step">' + t("lg.col.step") + "</th><th>" + t("lg.col.message") + "</th></tr></thead>";
    return '<table class="tbl tbl--rows tbl--fixed lg__tbl">' + head + "<tbody>" + list.map(eventRow).join("") + "</tbody></table>";
  }

  /* ---------- LG-02: audit ---------- */
  var RES = { ok: ["done", "check"], denied: ["stopped", "alert"], failed: ["failed", "alert"] };
  function auditRow(a) {
    var vars = Object.assign({}, a.vars), obj, act = t("lg.aud.act." + a.action);
    if (typeof vars.limit === "number") { vars.limit = money(vars.limit); }
    obj = t("lg.aud.obj." + a.obj, vars);
    return '<tr data-row><td class="muted lg__time">' + esc(when(a.iso)) + '</td><td><span class="ellipsis" title="' + esc(act) + '">' + esc(act) + '</span></td><td><span class="ellipsis" title="' + esc(obj) + '">' + esc(obj) + '</span></td><td><span class="lg__res">' + u.pill(RES[a.result][0], t("lg.aud.res." + a.result), RES[a.result][1]) + (a.why ? '<span class="muted ellipsis">' + esc(t("lg.aud.why." + a.why)) + "</span>" : "") + "</span></td></tr>";
  }
  function auditTable(list) {
    return '<table class="tbl tbl--rows tbl--fixed lg__tbl"><thead><tr><th class="lgc-atime">' + t("lg.col.time") + '</th><th class="lgc-aact">' + t("lg.col.action") + '</th><th class="lgc-aobj">' + t("lg.col.object") + '</th><th class="lgc-ares">' + t("lg.col.result") + "</th></tr></thead><tbody>" + list.map(auditRow).join("") + "</tbody></table>";
  }

  var more = function (shown, total, key) {
    return '<div class="lg__more"><span class="muted">' + esc(t(key, { shown: f.number(shown), total: f.number(total) })) + "</span>" + u.btn({ kind: "ghost", size: "sm", text: t("lg.more") }) + "</div>";
  };

  O.screens.log = function (c) {
    var tab = c.tab === "audit" ? "audit" : "runs", st = c.state, level = LEVELS.indexOf(c.group) >= 0 ? c.group : "all", dir = c.sort === "asc" ? "asc" : "desc", run = c.run || "";
    var runsSrc = st === "many" ? L.many : (st === "long" ? L.long : L.normal), audSrc = st === "many" ? A.many : A.normal;
    var none = st === "empty", bare = none || st === "error";
    var byRun = run ? runsSrc.filter(function (e) { return e.run === run; }) : runsSrc;
    var nRuns = none ? 0 : (run ? byRun.length : (st === "many" ? L.manyTotal : runsSrc.length)), nAud = none ? 0 : (st === "many" ? A.manyTotal : audSrc.length);
    var body = "", unread = bare || st === "loading" ? 0 : byRun.filter(function (e) { return e.unread; }).length;
    if (st === "loading") { body = skel(10); }
    else if (st === "error") { body = tab === "runs" ? errorBox("lg.error.title", "lg.error.text") : errorBox("lg.aud.error.title", "lg.aud.error.text"); }
    else if (none) { body = tab === "runs" ? emptyBox("log", "lg.empty.title", "lg.empty.text") : emptyBox("shield", "lg.aud.empty.title", "lg.aud.empty.text"); }
    else if (tab === "runs") {
      var list = level === "all" ? byRun.slice() : byRun.filter(function (e) { return e.level === level; });
      if (dir === "asc") { list.reverse(); }
      body = list.length ? runsTable(list, dir) + (st === "many" && level === "all" && !run ? more(list.length, L.manyTotal, "lg.shown") : "") : '<div class="empty empty--page">' + u.ic("log") + '<p class="muted">' + t("lg.filter.empty") + "</p></div>";
    } else {
      body = auditTable(dir === "asc" ? audSrc.slice().reverse() : audSrc) + (st === "many" ? more(audSrc.length, A.manyTotal, "lg.aud.shown") : "");
    }
    var tabs = '<div class="tabs" role="tablist" aria-label="' + esc(t("lg.tabs.label")) + '">' + ["runs", "audit"].map(function (k) {
      return '<button type="button" role="tab" class="tabs__tab" data-param="tab=' + k + '&group=all&sort=desc" aria-selected="' + (tab === k) + '">' + t("lg.tab." + k) + ' <span class="muted lg__count">' + f.number(k === "runs" ? nRuns : nAud) + "</span></button>";
    }).join("") + "</div>";
    var flag = tab === "runs" && unread ? '<button type="button" class="lg__unread" data-param="group=error">' + u.ic("alert", "icon--sm") + "<strong>" + esc(O.plural("lg.unread", unread)) + "</strong></button>" : "";
    var tools = bare || st === "loading" ? "" : (tab === "runs"
      ? '<div class="pr__toolbar lg__tools">' + search() + '<div class="seg" role="group" aria-label="' + esc(t("lg.filter.label")) + '">' + LEVELS.map(function (s) { return '<button type="button" class="seg__btn" data-param="group=' + s + '"' + (level === s ? ' aria-pressed="true"' : "") + ">" + t("lg.filter." + s) + "</button>"; }).join("") + "</div>" +
        pickRun(t("lg.select.run"), D.logRuns.indexOf(run) >= 0 || !run ? D.logRuns : D.logRuns.concat(run), run, runLabelOf(runsSrc)) + pick(t("lg.select.step"), [t("lg.all.steps"), "run", "check", "claim", "daily", "limit", "sign"]) + "</div>"
      : '<div class="pr__toolbar lg__tools">' + search() + '<p class="muted lg__note">' + u.ic("lock", "icon--sm") + t("lg.aud.note") + "</p></div>");
    var action = u.btn({ icon: "download", text: t("lg.export"), overlay: tab === "audit" ? "log-export-audit" : "log-export" });
    return { layout: "app", nav: "log", title: "shell.nav.log", actions: bare ? "" : action,
      body: '<section class="card pr__main lg__main"><div class="pr__toolbar lg__head">' + tabs + flag + "</div>" + tools + '<div class="card__scroll pr__table lg__list">' + body + "</div></section>" };
  };

  /* ---------- LG-03: event details (right panel) ---------- */
  function findEvent(c) {
    var src = c.state === "long" ? L.long : (c.state === "many" ? L.many : L.normal);
    return src.filter(function (e) { return e.id === c.target; })[0] || src.filter(function (e) { return e.unread; })[0] || src[0];
  }
  function drawer(c) {
    var e = findEvent(c), msg = text(e), row = function (k, v) { return "<div><dt>" + t(k) + "</dt><dd>" + v + "</dd></div>"; };
    var fields = '<dl class="kv lg__kv">' + row("lg.ev.time", esc(when(e.iso))) + row("lg.ev.level", lvlPill(e.level)) +
      row("lg.ev.run", e.run ? '<span class="lg__val">' + esc(runName(e)) + "</span>" : esc(t("lg.system"))) + row("lg.ev.step", e.step ? '<span class="mono">' + esc(e.step) + "</span>" : esc(t("lg.none"))) +
      row("lg.ev.item", e.item ? '<span class="lg__val">' + esc(e.item) + "</span>" : esc(t("lg.none"))) + row("lg.ev.attempt", e.attempt ? esc(String(e.attempt)) : esc(t("lg.none"))) + "</dl>";
    var note = !e.run ? '<p class="muted">' + t("lg.ev.system") + "</p>" : (!e.item ? '<p class="muted">' + t("lg.ev.noItem") + "</p>" : "");
    var open = e.run ? '<div class="row-actions">' + u.btn({ icon: "runs", text: t("lg.ev.open"), go: "screen=run&state=" + cardOf(e.run) }) + "</div>" : "";
    return '<div class="overlay overlay--drawer" data-opening role="dialog" aria-modal="true" aria-label="' + esc(t("lg.ev.title")) + '"><div class="overlay__scrim" data-close></div><aside class="drawer drawer--wide"><header class="drawer__head"><div class="lg__dhead"><h2 class="dialog__title">' + t("lg.ev.title") + "</h2></div>" +
      u.btn({ kind: "ghost", iconOnly: true, icon: "x", aria: t("common.button.close"), close: true }) + '</header><div class="drawer__body">' + fields + '<div class="lg__msgbox"><h2 class="sec__title">' + t("lg.ev.message") + '</h2><p class="lg__msg">' + esc(msg) + "</p></div>" + note + open + "</div></aside></div>";
  }
  O.overlays["log-event"] = drawer;

  /* ---------- LG-04: CSV export ---------- */
  function exportDialog(set) {
    var runs = set === "runs", cols = runs ? ["time", "run", "level", "step", "message", "item", "attempt"] : ["time", "action", "object", "result"];
    var radios = ["runs", "audit"].map(function (k) { return '<label class="choice"><input type="radio" name="lgx"' + (set === k ? " checked" : "") + '><span class="choice__mark"></span><span class="choice__text">' + t("lg.exp." + k) + "</span></label>"; }).join("");
    var period = '<div class="field"><label class="field__label" for="lgx-period">' + t("lg.exp.period") + '</label><div class="select-wrap"><select class="input" id="lgx-period">' + ["p24", "p7", "p30", "pall"].map(function (p, i) { return "<option" + (i === 1 ? " selected" : "") + ">" + esc(t("lg.exp." + p)) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div></div>";
    var checks = '<div class="checks">' + cols.map(function (k, i) { return u.check({ id: "lgc" + i, label: t("lg.col." + k), checked: true }); }).join("") + "</div>";
    return u.dialog({ icon: "download", title: t("lg.exp.title"), body: t("lg.exp.note"), content: '<div class="form"><div class="field"><span class="field__label">' + t("lg.exp.what") + '</span><div class="choices">' + radios + "</div></div>" + period +
      '<div class="field"><span class="field__label">' + t("lg.exp.columns") + "</span>" + checks + "</div></div>",
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ kind: "primary", text: t("lg.exp.action"), overlay: "log-export-done" }) });
  }
  O.overlays["log-export"] = function () { return exportDialog("runs"); };
  O.overlays["log-export-audit"] = function () { return exportDialog("audit"); };
  O.overlays["log-export-done"] = function (c) {
    return '<div class="toasts">' + u.toast("success", t("lg.exp.done.title"), t("lg.exp.done.text", { file: c.tab === "audit" ? D.logExport.auditFile : D.logExport.runsFile }), "check") + "</div>";
  };
})();
