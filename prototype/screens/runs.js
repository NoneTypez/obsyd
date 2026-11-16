/* Module 6: runs (RN-01…RN-05). List, new-run wizard with mandatory limits, run card, dialogs. ADR 0006: no run without limits. */
(function () {
  var O = window.OBSYD, u = O.ui, D = O.data, f = O.format, t = function (k, v) { return O.t(k, v); }, esc = u.esc, N = D.runNew;
  var STEPS = ["project", "targets", "limits", "preview", "permit"];
  var money = function (c) { return f.usd(c); };
  var money2 = function (c) { return f.usd(c, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var skel = function (n) { var r = ""; for (var i = 0; i < n; i++) { r += '<div class="skelrow"><span class="skeleton" style="--sk:34%"></span><span class="skeleton" style="--sk:14%"></span><span class="skeleton" style="--sk:20%"></span><span class="skeleton" style="--sk:12%"></span><span class="skeleton" style="--sk:10%"></span></div>'; } return r; };
  var errorBox = function (title, text) { return '<div class="empty empty--page">' + u.ic("alert") + '<p class="empty__title">' + t(title) + '</p><p class="muted">' + t(text) + "</p>" + u.btn({ icon: "refresh", text: t("common.button.retry") }) + "</div>"; };
  var search = function () { return '<div class="input-wrap pr__search">' + u.ic("search", "icon--sm") + '<input class="input input--search" type="search" placeholder="' + esc(t("rn.search")) + '" aria-label="' + esc(t("rn.search")) + '"></div>'; };
  var select = function (id, label, options, sel, hint) { return '<div class="field"><label class="field__label" for="' + id + '">' + esc(label) + '</label><div class="select-wrap"><select class="input" id="' + id + '">' + options.map(function (o) { return "<option" + (o === sel ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>" + u.ic("chevron-down", "icon--sm") + "</div>" + (hint ? '<p class="field__hint">' + esc(hint) + "</p>" : "") + "</div>"; };
  var stat = function (k, v) { return '<div class="pf__stat"><span class="muted">' + t(k) + '</span><strong class="pf__big">' + v + "</strong></div>"; };

  /* status of a run, always word + icon, never colour alone */
  var RUN = { running: ["run", "refresh"], paused: ["", "pause"], stopped: ["", "stop"], limit: ["stopped", "alert"], done: ["done", "check"], doneErr: ["stopped", "alert"], failed: ["failed", "alert"] };
  var runPill = function (s) { return u.pill(RUN[s][0], t("rn.status." + s), RUN[s][1]); };
  var ITEM = { queued: ["", "clock"], running: ["run", "refresh"], done: ["done", "check"], failed: ["failed", "alert"], stopped: ["stopped", "stop"] };
  var itemPill = function (s) { return u.pill(ITEM[s][0], t("rn.item." + s), ITEM[s][1]); };
  /* run status → state of the run card, and back */
  var CARD = { running: "running", paused: "paused", stopped: "stopped-user", limit: "stopped-limit", done: "done", doneErr: "done-errors", failed: "failed" };
  var FILTERS = ["all", "done", "stopped", "failed"], GROUP = { done: ["done", "doneErr"], stopped: ["stopped", "limit"], failed: ["failed"] };
  var plugName = function (id) { return id; };

  /* ---------- RN-01: list ---------- */
  function activeCard(r) {
    var left = r.minutesLeft;
    return '<article class="rn__act"><div class="run__row"><button type="button" class="rowlink" data-go="screen=run&state=running"><span class="ellipsis">' + esc(r.project) + " · " + esc(plugName(r.plugin)) + "</span></button>" + runPill(r.status) + "</div>" +
      '<div class="run__row run__meta"><span>' + esc(O.plural("run.actions", r.total, { done: f.number(r.done) })) + "</span><span>" + esc(t("run.timeLeft", { time: f.duration(left) })) + "</span></div>" +
      u.meter(Math.round((r.spentCents / r.limitCents) * 100)) +
      '<div class="run__row run__meta"><span>' + esc(t("run.limit", { spent: money(r.spentCents), limit: money(r.limitCents) })) + '</span></div><div class="rn__actbtns">' +
      u.btn({ size: "sm", text: t("rn.card.open"), go: "screen=run&state=running" }) + u.btn({ kind: "ghost", size: "sm", icon: "pause", text: t("rn.card.pause"), go: "screen=run&state=paused" }) + "</div></article>";
  }
  function histRow(h) {
    var st = CARD[h.status];
    return '<tr data-row><td><button type="button" class="rowlink" data-go="screen=run&state=' + st + '"><span class="ellipsis">' + esc(h.project) + " · " + esc(plugName(h.plugin)) + "</span></button></td><td>" + runPill(h.status) + '</td><td class="muted">' + esc(t("rn.r.of", { value: f.number(h.done), limit: f.number(h.total) })) + '</td><td class="muted">' + esc(t("rn.r.of", { value: money(h.spentCents), limit: money(h.limitCents) })) + '</td><td class="col-upd muted">' + esc(f.date(h.startIso)) + " " + esc(f.time(h.startIso)) + '</td><td class="muted">' + esc(f.duration(h.minutes)) + '</td><td class="right">' +
      u.btn({ id: "rnrow-" + h.id, kind: "ghost", size: "sm", iconOnly: true, icon: "more", aria: t("common.button.more"), overlay: "run-menu", target: h.id }) + "</td></tr>";
  }
  O.screens.runs = function (c) {
    var st = c.state, src = D.runList[st === "many" ? "many" : (st === "long" ? "long" : "normal")], filter = FILTERS.indexOf(c.group) >= 0 ? c.group : "all";
    var S = u.sorter(c, { def: { key: "start", dir: "desc" }, text: ["run"], cols: { run: function (h) { return h.project + " " + h.plugin; }, acts: function (h) { return h.done; }, spent: function (h) { return h.spentCents; }, start: function (h) { return Date.parse(h.startIso); }, dur: function (h) { return h.minutes; } } });
    var hist = S.rows(filter === "all" ? src : src.filter(function (h) { return GROUP[filter].indexOf(h.status) >= 0; }));
    var newBtn = u.btn({ kind: "primary", icon: "plus", text: t("rn.new"), go: "screen=run-new&step=project" });
    var active, history;
    if (st === "loading") {
      active = '<div class="rn__skel">' + skel(2) + "</div>"; history = skel(7);
    } else if (st === "error") {
      active = ""; history = errorBox("rn.error.title", "rn.error.text");
    } else if (st === "empty") {
      active = ""; history = '<div class="empty empty--page">' + u.ic("runs") + '<p class="empty__title">' + t("rn.empty.title") + '</p><p class="muted rn__emptytext">' + t("rn.empty.text") + "</p>" + newBtn + "</div>";
    } else {
      var acts = st === "idle" ? [] : D.runList.active;
      active = acts.length ? '<div class="rn__acts">' + acts.map(activeCard).join("") + "</div>" : '<div class="empty empty--inline">' + u.ic("runs") + '<p class="empty__title">' + t("rn.active.none") + '</p><p class="muted rn__emptytext">' + t("rn.active.none.text") + "</p></div>";
      history = hist.length ? '<table class="tbl tbl--rows tbl--fixed"><thead><tr>' + S.th("run", t("rn.col.run"), "col-run") + '<th class="col-status">' + t("rn.col.status") + '</th>' + S.th("acts", t("rn.col.actions"), "col-acts") + S.th("spent", t("rn.col.spent"), "col-spent") + S.th("start", t("rn.col.started"), "col-upd col-start") + S.th("dur", t("rn.col.duration"), "col-dur") + '<th class="col-menu"></th></tr></thead><tbody>' + hist.map(histRow).join("") + "</tbody></table>" : '<div class="empty empty--page"><p class="muted">' + t("rn.filter.empty") + "</p></div>";
    }
    var toolbar = '<div class="pr__toolbar">' + search() + '<div class="seg" role="group" aria-label="' + esc(t("rn.filter.label")) + '">' + FILTERS.map(function (s) {
      return '<button type="button" class="seg__btn" data-param="group=' + s + '"' + (filter === s ? ' aria-pressed="true"' : "") + ">" + t("rn.filter." + s) + "</button>";
    }).join("") + "</div></div>";
    var full = st === "empty" || st === "error";
    return { layout: "app", nav: "runs", title: "shell.nav.runs", actions: u.btn({ icon: "download", text: t("ex2.btn"), overlay: "run-export" }) + newBtn,
      body: (full ? "" : '<section class="card rn__active"><h2 class="card__title">' + t("rn.active.title") + "</h2>" + active + "</section>") +
        '<section class="card pr__main rn__hist">' + (full ? "" : '<h2 class="card__title rn__histtitle">' + t("rn.hist.title") + "</h2>" + toolbar) + '<div class="card__scroll pr__table rn__table">' + history + "</div></section>" };
  };

  var menu = function (anchor, items) {
    return '<div class="menu" role="menu" data-opening data-anchor="' + anchor + '" data-place="bottom-end">' + items.map(function (m) {
      return '<button type="button" class="menu__item" role="menuitem" data-go="' + m[2] + '">' + u.ic(m[1], "icon--sm") + "<span>" + t(m[0]) + "</span></button>";
    }).join("") + "</div>";
  };
  O.overlays["run-menu"] = function (c) {
    var h = D.runList.normal.filter(function (x) { return x.id === (c.target || "h1"); })[0] || D.runList.normal[0];
    return menu("rnrow-" + h.id, [["rn.menu.open", "runs", "screen=run&state=" + CARD[h.status]], ["rn.menu.log", "log", "screen=log&run=" + h.id], ["rn.menu.again", "plus", "screen=run-new&step=limits"]]);
  };
  O.overlays["run-toasts"] = function () {
    return '<div class="toasts">' + u.toast("success", t("rn.toast.done.title"), t("rn.toast.done.text"), "check") + u.toast("error", t("rn.toast.failed.title"), t("rn.toast.failed.text"), "alert") + "</div>";
  };

  /* ---------- RN-02: new run wizard ---------- */
  function stepper(cur) {
    var idx = STEPS.indexOf(cur);
    return '<ol class="steps">' + STEPS.map(function (s, i) {
      var state = i < idx ? "done" : (i === idx ? "current" : "todo");
      return '<li class="steps__item" data-state="' + state + '"' + (state === "current" ? ' aria-current="step"' : "") + '><span class="steps__mark">' + (state === "done" ? u.ic("check", "icon--sm") : (i + 1)) + "</span><span>" + t("rn.step." + s) + "</span></li>";
    }).join("") + "</ol>";
  }
  var projectOf = function (id) { return N.projects.filter(function (p) { return p.id === id; })[0]; };
  var go = function (step, c, extra) { return "screen=run-new&step=" + step + (c.target ? "&target=" + c.target : "") + (extra || ""); };
  var wizFoot = function (backGo, backText, next) { return u.btn({ kind: "ghost", text: backText, go: backGo }) + next; };

  function projectStep(c) {
    var sel = projectOf(c.target), proj = sel || null;
    var rows = N.projects.map(function (p) {
      return '<label class="choice choice--row"><input type="radio" name="pj"' + (sel && sel.id === p.id ? " checked" : "") + ' data-go="' + go("project", { target: p.id }) + '"><span class="choice__mark"></span><span class="choice__text rn__proj"><b class="ellipsis">' + esc(p.name) + "</b>" + u.pill(p.status === "claim" ? "done" : (p.status === "active" ? "run" : ""), t("dash.status." + p.status)) + '<span class="muted">' + esc(O.plural("rn.p.profiles", p.profiles)) + "</span></span></label>";
    }).join("");
    var plugs = proj ? proj.plugins.map(function (id) { return id + " v" + N.plugins[id]; }) : [];
    var body = '<div class="split"><section class="form"><div class="field"><span class="field__label">' + t("rn.p.project") + '</span><div class="choices">' + rows + "</div></div></section>" +
      '<section class="form">' + (proj ? select("rn-plugin", t("rn.p.plugin"), plugs, plugs[0], t("rn.p.pluginHint")) : '<div class="field"><span class="field__label">' + t("rn.p.plugin") + '</span><p class="muted">' + t("rn.p.none") + "</p></div>") + "</section></div>";
    return { body: body, foot: wizFoot("screen=runs", t("rn.w.cancel"), u.btn({ kind: "primary", text: t("rn.w.next"), go: go("targets", c), disabled: !proj })) };
  }
  function targetsStep(c) {
    var skipped = N.skipped, body = '<div class="split"><section class="form"><div class="field"><span class="field__label">' + t("rn.t.mode") + '</span><div class="choices choices--row"><label class="choice"><input type="radio" name="rm" checked><span class="choice__mark"></span><span class="choice__text">' + t("rn.t.mode.profiles") + '</span></label><label class="choice"><input type="radio" name="rm"><span class="choice__mark"></span><span class="choice__text">' + t("rn.t.mode.wallets") + "</span></label></div></div>" +
      select("rn-scope", t("rn.t.scope"), [t("rn.t.scope.all")].concat(N.scopes.slice(1).map(function (s) { return t("rn.t.scope.group", { name: s.name }); })), t("rn.t.scope.all")) +
      u.field({ id: "rn-count", label: t("rn.t.count"), mono: true, value: String(N.targets), hint: t("rn.t.count.hint") }) + "</section>" +
      '<aside class="bt__skipbox"><div class="pf__sum rn__sum">' + stat("rn.t.sum.targets", N.targets) + stat("rn.t.sum.actions", N.targets * N.perTarget) + stat("rn.t.sum.skipped", skipped.length) + '</div><h2 class="sec__title">' + t("rn.t.skipped.title") + '</h2><div class="rejects">' + skipped.map(function (s) { return '<div class="reject reject--stack"><b>' + esc(s.label) + '</b><span class="muted">' + t("rn.t.skip." + s.reason) + "</span></div>"; }).join("") + '</div><p class="muted">' + t("rn.t.skipped.note") + "</p></aside></div>";
    return { body: body, foot: wizFoot(go("project", c), t("rn.w.back"), u.btn({ kind: "primary", text: t("rn.w.next"), go: go("limits", c) })) };
  }
  function limitsStep(c) {
    var st = c.state, L = N.defaultLimits, empty = st === "empty", ceil = st === "error", bad = empty || ceil;
    var banner = empty ? '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + t("rn.l.error.empty") + "</p></div>" : "";
    var maxVal = empty ? "" : (ceil ? money(600000) : money(L.maxCents));
    /* each limit is drawn as an empty meter with its amber end-stop: the run stops when the fill reaches it */
    var gauge = function (key, vars) { return bad ? "" : '<div class="rn__gauge">' + u.meter(0) + '<p class="muted">' + t(key, vars) + "</p></div>"; };
    var body = banner + '<p class="muted rn__intro">' + t("rn.l.intro") + " " + t("rn.l.ceiling", { limit: money(N.ceilingCents) }) + '</p><div class="rn__limits-form">' +
      u.field({ id: "rl-max", label: t("rn.l.max"), mono: true, value: maxVal, placeholder: money(L.maxCents), hint: ceil ? "" : t("rn.l.max.hint"), error: empty ? t("rn.l.required") : (ceil ? t("rn.l.error.ceiling", { value: money(600000), ceiling: money(N.ceilingCents) }) : "") }) + gauge("rn.l.gauge.max", { value: money(L.maxCents) }) +
      u.field({ id: "rl-act", label: t("rn.l.actions"), mono: true, value: empty ? "" : String(L.maxActions), placeholder: String(L.maxActions), hint: t("rn.l.actions.hint"), error: empty ? t("rn.l.required") : "" }) + gauge("rn.l.gauge.actions", { value: O.format.number(L.maxActions) }) +
      u.field({ id: "rl-time", label: t("rn.l.time"), mono: true, value: empty ? "" : String(L.hours), placeholder: String(L.hours), hint: t("rn.l.time.hint"), error: empty ? t("rn.l.required") : "" }) + gauge("rn.l.gauge.time", { value: L.hours }) + "</div>";
    return { body: body, foot: wizFoot(go("targets", c), t("rn.w.back"), u.btn({ kind: "primary", text: t("rn.w.next"), go: go("preview", c), disabled: bad })) };
  }
  function previewStep(c) {
    var P = N.preview, loading = c.state === "loading", shown = P.rows, rest = N.targets - shown.length;
    var table = '<table class="tbl tbl--rows"><thead><tr><th>' + t("rn.v.col.target") + "</th><th>" + t("rn.v.col.wallet") + "</th><th>" + t("rn.v.col.steps") + '</th><th class="right">' + t("rn.v.col.est") + "</th></tr></thead><tbody>" + shown.map(function (r) {
      return '<tr><td><span class="ellipsis">' + esc(r.name) + '</span></td><td class="mono muted">' + esc(r.addr) + '</td><td class="muted">' + t("rn.v.steps") + '</td><td class="right">' + esc(money2(r.cents)) + "</td></tr>";
    }).join("") + '</tbody></table><p class="muted rn__more">' + esc(O.plural("rn.v.more", rest)) + "</p>";
    var dry = loading
      ? '<div class="rn__dry"><h2 class="sec__title">' + t("rn.v.dry.title") + '</h2><p class="rn__dryline">' + u.ic("refresh", "icon--sm") + "<span>" + esc(t("rn.v.dry.loading", { done: 32, total: N.dry.total })) + "</span></p>" + u.meter(64, false) + '<p class="muted">' + t("rn.v.dry.wait") + "</p></div>"
      : '<div class="rn__dry"><h2 class="sec__title">' + t("rn.v.dry.title") + '</h2><div class="banner">' + u.ic("alert") + '<div class="banner__text"><p><b>' + esc(t("rn.v.dry.result", { ok: N.dry.ok, total: N.dry.total })) + "</b></p><p>" + t("rn.v.dry.note") + '</p></div></div><div class="rejects"><div class="reject reject--stack"><b>' + esc(N.dry.failedLabel) + '</b><span class="muted">' + esc(t("rn.v.dry.problem")) + "</span></div></div></div>";
    var body = '<div class="pf__sum">' + stat("rn.v.stat.targets", N.targets) + stat("rn.v.stat.actions", N.targets * N.perTarget) + stat("rn.v.stat.est", esc(money(P.estCents))) + stat("rn.v.stat.gas", esc(money(P.gasCents))) + '</div><div class="bt__cols"><div class="bt__ops">' + table + "</div>" + dry + "</div>";
    return { body: body, foot: wizFoot(go("limits", c), t("rn.w.back"), u.btn({ kind: "primary", text: t("rn.v.start"), go: go("permit", c), disabled: loading })) };
  }
  function permitStep(c) {
    var L = N.defaultLimits, row = function (k, v) { return '<div class="rn__kv"><span class="muted">' + t(k) + "</span><strong>" + v + "</strong></div>"; };
    var body = '<div class="rn__permit"><h2 class="sec__title">' + t("rn.perm.title") + '</h2><p class="muted">' + t("rn.perm.text") + '</p><div class="rn__summary">' +
      row("rn.perm.sum.project", esc("Nebula L2 · claim v" + N.plugins.claim)) + row("rn.perm.sum.targets", esc(O.plural("rn.p.profiles", N.targets))) + row("rn.perm.sum.limits", esc(t("rn.perm.limits", { spend: money(L.maxCents), actions: L.maxActions, hours: L.hours }))) +
      '</div><div class="banner">' + u.ic("lock") + '<p class="banner__text">' + t("rn.perm.note") + "</p></div></div>";
    return { body: body, foot: wizFoot(go("preview", c), t("rn.w.back"), u.btn({ kind: "primary", icon: "key", text: t("rn.perm.action"), overlay: "run-permit" })) };
  }
  O.screens["run-new"] = function (c) {
    var cur = STEPS.indexOf(c.step) >= 0 ? c.step : "project";
    var r = { project: projectStep, targets: targetsStep, limits: limitsStep, preview: previewStep, permit: permitStep }[cur](c);
    return { layout: "app", nav: "runs", title: "rn.new", crumb: u.btn({ kind: "ghost", size: "sm", icon: "arrow-left", text: t("rn.back"), go: "screen=runs" }),
      body: '<section class="card bt">' + stepper(cur) + '<div class="card__scroll bt__body">' + r.body + '</div><div class="bt__foot">' + r.foot + "</div></section>" };
  };
  O.overlays["run-permit"] = function () {
    var L = N.defaultLimits, sum = u.sumbox([[t("rn.perm.sum.targets"), esc(O.plural("rn.p.profiles", N.targets))], [t("rn.perm.sum.limits"), esc(t("rn.perm.limits", { spend: money(L.maxCents), actions: L.maxActions, hours: L.hours }))]]);
    return u.dialog({ icon: "key", title: t("rn.permit.title"), body: t("rn.permit.body"), content: sum + '<div class="field"><label class="field__label" for="rp-input">' + t("rn.permit.prompt") + '</label><input class="input input--mono" id="rp-input" data-typed="' + esc(t("rn.permit.value")) + '" data-gates="rp-go" autocomplete="off"></div>',
      footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ id: "rp-go", kind: "primary", text: t("rn.permit.action"), disabled: true, go: "screen=run&state=running" }) });
  };

  /* ---------- RN-03…05: run card ---------- */
  var TERMINAL = ["stopped-user", "stopped-limit", "done", "done-errors", "failed"];
  function limitBlock(label, value, limit, pct) {
    var full = pct >= 100;
    return '<div class="rn__lim' + (full ? " rn__lim--full" : "") + '"><div class="run__row"><span class="muted">' + t(label) + "</span><strong>" + (full ? u.pill("stopped", t("rn.r.atLimit"), "alert") + " " : "") + esc(t("rn.r.of", { value: value, limit: limit })) + "</strong></div>" + u.meter(Math.min(pct, 100)) + "</div>";
  }
  function itemsTable(d, long) {
    return '<table class="tbl tbl--rows tbl--fixed"><thead><tr><th class="col-target">' + t("rn.r.col.target") + '</th><th class="col-istatus">' + t("rn.r.col.status") + '</th><th class="col-steps">' + t("rn.r.col.steps") + '</th><th class="col-tries">' + t("rn.r.col.tries") + "</th><th>" + t("rn.r.col.error") + "</th></tr></thead><tbody>" + d.items.map(function (x) {
      var err = x.err ? t("rn.err." + x.err) : "";
      return '<tr data-row><td><span class="ellipsis" title="' + esc(x.name) + '">' + esc(x.name) + "</span></td><td>" + itemPill(x.status) + '</td><td class="muted">' + esc(t("rn.r.step", { done: x.steps, total: 2 })) + '</td><td class="muted">' + x.attempts + '</td><td class="' + (x.err ? "" : "muted") + '"><span class="ellipsis" title="' + esc(err) + '">' + esc(err) + "</span></td></tr>";
    }).join("") + "</tbody></table>";
  }
  var LVL = { info: "info", warn: "alert", error: "alert" };
  function log(d, st) {
    var live = st === "running" || st === "many" || st === "long";
    return '<aside class="rn__log"><div class="run__row"><h2 class="sec__title">' + t("rn.r.log") + "</h2>" + (live ? u.pill("run", t("rn.r.live"), "refresh") : u.pill("", t("rn.r.ended"), "clock")) + '</div><div class="rn__events card__scroll">' + d.events.map(function (e) {
      var vars = Object.assign({}, e.vars); if (vars.err) { vars.err = t("rn.err." + vars.err); } ["limit", "spent"].forEach(function (k) { if (typeof vars[k] === "number") { vars[k] = money(vars[k]); } });
      return '<div class="ev ev--' + e.level + '"><span class="mono muted">' + esc(f.time(e.iso)) + '</span><span class="ev__body">' + (e.level === "info" ? "" : '<span class="ev__lvl">' + u.ic(LVL[e.level], "icon--sm") + t("rn.lvl." + e.level) + "</span> ") + '<span class="mono muted">' + esc(e.step) + "</span> " + esc(t("rn.ev." + e.key, vars)) + "</span></div>";
    }).join("") + "</div></aside>";
  }
  function banner(st, d) {
    var rest = d.counts.stopped, failed = d.counts.failed;
    if (st === "paused") { return '<div class="banner">' + u.ic("pause") + '<p class="banner__text">' + t("rn.b.paused") + "</p></div>"; }
    if (st === "stopped-user") { return '<div class="banner">' + u.ic("stop") + '<p class="banner__text">' + t("rn.b.stopped") + "</p></div>"; }
    if (st === "stopped-limit") { return '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(O.plural("rn.b.limit", rest, { spent: money(d.spentCents), limit: money(d.limits.maxCents) })) + "</p></div>"; }
    if (st === "done") { return '<div class="banner banner--ok">' + u.ic("check") + '<p class="banner__text">' + t("rn.b.done") + "</p></div>"; }
    if (st === "done-errors") { return '<div class="banner">' + u.ic("alert") + '<p class="banner__text">' + esc(O.plural("rn.b.doneErr", failed)) + "</p></div>"; }
    if (st === "failed") { return '<div class="banner banner--bad">' + u.ic("alert") + '<p class="banner__text">' + esc(O.plural("rn.b.failed", rest, { plugin: d.crash })) + "</p></div>"; }
    return "";
  }
  function runActions(st, d) {
    var log = u.btn({ kind: "ghost", icon: "log", text: t("rn.btn.log"), go: "screen=log&run=" + d.id }), again = "screen=run-new&step=limits&target=nebula";
    if (st === "running") { return u.btn({ icon: "pause", text: t("rn.btn.pause"), go: "screen=run&state=paused" }) + u.btn({ kind: "ghost", icon: "refresh", text: t("rn.btn.retry"), overlay: "run-retry" }) + u.btn({ kind: "danger", icon: "stop", text: t("rn.btn.stop"), overlay: "run-stop" }); }
    if (st === "paused") { return u.btn({ kind: "primary", icon: "arrow-right", text: t("rn.btn.resume"), go: "screen=run&state=running" }) + u.btn({ kind: "ghost", icon: "refresh", text: t("rn.btn.retry"), overlay: "run-retry" }) + u.btn({ kind: "danger", icon: "stop", text: t("rn.btn.stop"), overlay: "run-stop" }); }
    if (st === "done") { return log + u.btn({ kind: "primary", icon: "plus", text: t("rn.btn.new"), go: "screen=run-new&step=project" }); }
    if (st === "done-errors") { return log + u.btn({ kind: "primary", icon: "refresh", text: t("rn.btn.retry"), go: again }); }
    /* after a stop (limit or you) the continuation is the main action; after a crash the failed items are */
    if (st === "failed") { return log + u.btn({ icon: "arrow-right", text: t("rn.btn.rest"), go: again }) + u.btn({ kind: "primary", icon: "refresh", text: t("rn.btn.retry"), go: again }); }
    return log + u.btn({ icon: "refresh", text: t("rn.btn.retry"), go: again }) + u.btn({ kind: "primary", icon: "arrow-right", text: t("rn.btn.rest"), go: again });
  }
  O.screens.run = function (c) {
    var st = c.state, d = D.runDetail[RUN_STATE_OK(st) ? st : "running"];
    var crumb = u.btn({ kind: "ghost", size: "sm", icon: "arrow-left", text: t("rn.back"), go: "screen=runs" }), titleText = d.project + " · " + d.plugin;
    var body;
    if (st === "loading") {
      body = '<section class="card rn__run"><div class="rn__skel">' + skel(3) + '</div><div class="card__scroll">' + skel(9) + "</div></section>";
      return { layout: "app", nav: "runs", titleText: titleText, crumb: crumb, actions: "", body: body };
    }
    if (st === "error") {
      return { layout: "app", nav: "runs", titleText: titleText, crumb: crumb, actions: "", body: '<section class="card rn__run">' + errorBox("rn.err.run.title", "rn.err.run.text") + "</section>" };
    }
    var L = d.limits, isLive = st === "running" || st === "many" || st === "long", terminal = TERMINAL.indexOf(st) >= 0;
    var runStatus = d.status, k = d.counts, c3 = function (key, n) { return '<span class="rn__cnt' + (key === "failed" && n ? " rn__cnt--bad" : "") + '">' + t("rn.r.count." + key) + " <strong>" + f.number(n) + "</strong></span>"; };
    var counts = '<div class="rn__counts">' + runPill(runStatus) + c3("done", k.done) + c3("failed", k.failed) + (k.running ? c3("running", k.running) : "") + (k.queued ? c3("queued", k.queued) : "") + (k.stopped ? c3("stopped", k.stopped) : "") + '<span class="rn__cnt rn__cnt--end">' + t("rn.r.planned") + " <strong>" + esc(t("rn.r.of", { value: f.number(d.stepsDone), limit: f.number(d.planned) })) + "</strong></span></div>";
    var limits = '<div class="rn__limits">' + limitBlock("rn.r.spent", money(d.spentCents), money(L.maxCents), Math.round((d.spentCents / L.maxCents) * 100)) + limitBlock("rn.r.actions", f.number(d.attempts), f.number(L.maxActions), Math.round((d.attempts / L.maxActions) * 100)) + limitBlock("rn.r.time", f.duration(d.elapsed), f.duration(L.hours * 60), Math.round((d.elapsed / (L.hours * 60)) * 100)) + "</div>";
    body = '<section class="card rn__run">' + banner(st, d) + counts + limits + '<div class="rn__cols"><div class="card__scroll rn__items">' + itemsTable(d, st === "long") + "</div>" + log(d, st) + "</div></section>";
    return { layout: "app", nav: "runs", titleText: titleText, crumb: crumb, actions: runActions(isLive || st === "paused" ? (st === "paused" ? "paused" : "running") : st, d), body: body };
  };
  function RUN_STATE_OK(s) { return Object.prototype.hasOwnProperty.call(D.runDetail, s); }

  O.overlays["run-stop"] = function () {
    return u.dialog({ icon: "stop", danger: true, title: t("rn.stop.title"), body: t("rn.stop.body"), footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ kind: "danger", icon: "stop", text: t("rn.stop.action"), go: "screen=run&state=stopped-user" }) });
  };
  O.overlays["run-retry"] = function () {
    var n = D.runDetail.running.counts.failed;
    return u.dialog({ icon: "refresh", title: t("rn.retry.title"), body: O.plural("rn.retry.body", n), footer: u.btn({ kind: "ghost", text: t("common.button.cancel"), close: true }) + u.btn({ kind: "primary", icon: "refresh", text: t("rn.retry.action"), close: true }) });
  };
})();
